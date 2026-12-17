"""Sentinela - programa local (arquivo unico).

Faz tudo o que roda no computador: descobre IP, rede, MAC e hostname dos PCs,
guarda as contas/PCs do painel, recebe os alertas do simulador e responde ao
index.html em http://127.0.0.1:8765. Inicie pelo Sentinela_Rede.bat.
"""
import hmac
import json
import os
import platform
import re
import socket
import subprocess
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse



# ======================================================================
# CONFIGURACAO
# ======================================================================
PORTA = 8765
HOST = "127.0.0.1"
TAMANHO_LOTE = 32
ULTIMO_HOST = 254
TIMEOUT_PING_MS = 700
NOWIN = 0x08000000 if os.name == "nt" else 0
PASTA = os.path.dirname(os.path.abspath(__file__))
ARQUIVO_PROGRESSO = os.path.join(PASTA, "progresso.json")
ARQUIVO_DADOS = os.path.join(PASTA, "dados.json")


# ======================================================================
# ESTADO DA VARREDURA (progresso salvo em progresso.json)
# ======================================================================
S = {"estado": "parado", "meu_ip": "", "rede": "", "proximo": 1, "total": 254, "achados": []}

trava_cmd = threading.Lock()
parar = threading.Event()


def salvar_progresso():
    try:
        with open(ARQUIVO_PROGRESSO, "w") as f:
            json.dump(S, f)
    except Exception:
        pass


def carregar_progresso():
    try:
        with open(ARQUIVO_PROGRESSO) as f:
            d = json.load(f)
        if d.get("rede") == S["rede"]:
            S["proximo"], S["achados"] = d["proximo"], d["achados"]
    except Exception:
        pass


def zerar():
    S["proximo"], S["achados"], S["estado"] = 1, [], "parado"
    salvar_progresso()


# ======================================================================
# REDE: pegar IP, MAC, hostname e sistema
# ======================================================================
def meu_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


def rodar(args):
    return subprocess.run(args, capture_output=True, text=True, creationflags=NOWIN, timeout=6).stdout


def mac_local():
    h = "%012X" % uuid.getnode()
    return "-".join(h[i:i + 2] for i in range(0, 12, 2))


def mac_de(ip):
    if ip == S["meu_ip"]:
        return mac_local()
    try:
        a = re.search(r"([0-9a-f]{2}(?:-[0-9a-f]{2}){5})", rodar(["arp", "-a", ip]), re.I)
        if a:
            return a.group(1).upper().replace("-", ":")
    except Exception:
        pass
    return "?"


def hostname_de(ip):
    try:
        return socket.gethostbyaddr(ip)[0]
    except Exception:
        return "(desconhecido)"


def sistema_por_ttl(ttl):
    if 64 < ttl <= 128:
        return "Windows"
    if ttl <= 64:
        return "Linux/Android/macOS"
    return "Roteador/Outro"


def sonda(ip):
    try:
        saida = rodar(["ping", "-n", "1", "-w", str(TIMEOUT_PING_MS), ip])
    except Exception:
        return None
    m = re.search(r"TTL=(\d+)", saida, re.I)
    if not m or "bytes=" not in saida.lower():
        return None
    return {
        "ip": ip,
        "mac": mac_de(ip),
        "so": sistema_por_ttl(int(m.group(1))) + " (estimado)",
        "host": hostname_de(ip),
    }


# ======================================================================
# VARREDURA DA REDE (ping em lotes)
# ======================================================================
thread = None


def varrer():
    parar.clear()
    S["estado"] = "varrendo"
    with ThreadPoolExecutor(TAMANHO_LOTE) as ex:
        while S["proximo"] <= ULTIMO_HOST and not parar.is_set():
            inicio = S["proximo"]
            lote = list(range(inicio, min(inicio + TAMANHO_LOTE, ULTIMO_HOST + 1)))
            for r in ex.map(lambda n: sonda("%s.%d" % (S["rede"], n)), lote):
                if r:
                    S["achados"].append(r)
            S["proximo"] = lote[-1] + 1
            salvar_progresso()
    S["estado"] = "concluído" if S["proximo"] > ULTIMO_HOST else "parado"
    salvar_progresso()


def esta_rodando():
    return thread is not None and thread.is_alive()


def iniciar_varredura():
    global thread
    thread = threading.Thread(target=varrer, daemon=True)
    thread.start()


def parar_e_esperar():
    parar.set()
    if esta_rodando():
        thread.join()


# ======================================================================
# COMANDOS vindos do painel (iniciar, parar, continuar, reiniciar)
# ======================================================================
pendente = None


def enviar_comando(comando):
    global pendente
    with trava_cmd:
        pendente = comando


def executar(comando):
    if comando == "iniciar":
        parar_e_esperar()
        zerar()
        iniciar_varredura()
    elif comando == "continuar":
        if not esta_rodando() and S["proximo"] <= ULTIMO_HOST:
            iniciar_varredura()
    elif comando == "parar":
        parar.set()
    elif comando == "reiniciar":
        parar_e_esperar()
        zerar()


def loop_comandos():
    global pendente
    while True:
        with trava_cmd:
            comando, pendente = pendente, None
        if comando:
            executar(comando)
        time.sleep(0.2)


# ======================================================================
# PONTE: contas, PCs e alertas de cada usuario (dados.json)
# ======================================================================
# Ponte entre o painel (index.html), o simulador em CMD e os dados do usuario.
#
# O painel guarda usuarios e maquinas so no navegador. Aqui o programa guarda uma
# copia por usuario em dados.json, para o CMD conseguir ler os PCs e devolver os
# alertas que aparecem na aba Alertas.


trava_dados = threading.RLock()
DADOS = {"contas": {}}
MAX_ALERTAS = 500
PEDIDO_SYNC = False
MAX_MAQUINAS = 2000
STATUS_OK = ("online", "alerta", "offline")


def carregar_dados():
    global DADOS
    try:
        with open(ARQUIVO_DADOS, encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict) and isinstance(d.get("contas"), dict):
            DADOS = d
    except Exception:
        pass


def salvar_dados():
    try:
        tmp = ARQUIVO_DADOS + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(DADOS, f, ensure_ascii=False)
        os.replace(tmp, ARQUIVO_DADOS)
    except Exception:
        pass


def limpo(txt, tam=100):
    """Texto seguro para o CMD: troca qualquer simbolo perigoso por _."""
    return re.sub(r"[^\w .:\-/]", "_", str(txt if txt is not None else ""))[:tam]


def _achar(user):
    u = (user or "").strip().lower()
    if not u:
        return None
    for c in DADOS["contas"].values():
        if c.get("username", "").lower() == u or (c.get("email") and c["email"].lower() == u):
            return c
    return None


def autenticar(user, hash_):
    """Devolve (conta, erro). erro = '' quando o usuario e a senha conferem."""
    with trava_dados:
        c = _achar(user)
        if c is None:
            return None, "SEM_CONTA"
        a = str(c.get("hash", "")).encode("utf-8")
        b = str(hash_ or "").encode("utf-8")
        if not hmac.compare_digest(a, b):
            return None, "SENHA"
        return c, ""


def conta_ativa():
    """Conta que usou o painel por ultimo (a que esta logada no index.html)."""
    with trava_dados:
        contas = list(DADOS["contas"].values())
        if not contas:
            return None
        return max(contas, key=lambda c: c.get("atualizado", 0))


def sincronizar(corpo):
    d = json.loads(corpo)
    user = str(d.get("username", "")).strip()[:150]
    h = str(d.get("hash", ""))
    if not user or not h:
        return False
    maquinas = []
    for m in (d.get("maquinas") or [])[:MAX_MAQUINAS]:
        if not isinstance(m, dict):
            continue
        try:
            mid = int(m.get("id"))
        except (TypeError, ValueError):
            continue
        status = m.get("status") if m.get("status") in STATUS_OK else "online"
        maquinas.append({
            "id": mid,
            "name": str(m.get("name", ""))[:100],
            "ip": str(m.get("ip", ""))[:45],
            "host": str(m.get("host", ""))[:255],
            "mac": str(m.get("mac", ""))[:17],
            "so": str(m.get("so", ""))[:100],
            "location": str(m.get("location", ""))[:100],
            "status": status,
        })
    locais = []
    for l in (d.get("locais") or [])[:200]:
        l = str(l).strip()[:100]
        if l and l.lower() not in [x.lower() for x in locais]:
            locais.append(l)
    with trava_dados:
        chave = user.lower()
        c = DADOS["contas"].get(chave) or {"alertas": [], "seq": 0}
        c.update({
            "username": user,
            "email": str(d.get("email", ""))[:150],
            "name": str(d.get("name", ""))[:120],
            "hash": h,
            "maquinas": maquinas,
            "locais": locais,
            "atualizado": time.time(),
        })
        DADOS["contas"][chave] = c
        salvar_dados()
    return True


def resumo_login(c):
    return "OK|%s|%d" % (limpo(c.get("name") or c.get("username")), len(c["maquinas"]))


def maquinas_txt(c):
    """Uma maquina por linha: id|nome|ip|host|so|local|status (facil para o CMD)."""
    linhas = []
    for m in c["maquinas"]:
        linhas.append("|".join([
            str(m["id"]),
            limpo(m["name"]) or "-",
            limpo(m["ip"]) or "-",
            limpo(m["host"]) or "-",
            limpo(m["so"]) or "-",
            limpo(m["location"]) or "Sem local",
            limpo(m["status"]) or "online",
        ]))
    return "\n".join(linhas)


def registrar_alerta(c, mid, origem, porta, qtd, destino=None, extra=None):
    """mid = id do PC cadastrado. Para um IP digitado, mid=None e destino={"name","ip"}."""
    with trava_dados:
        maq = next((m for m in c["maquinas"] if m["id"] == mid), None) if mid is not None else None
        if maq is None:
            maq = destino
        if maq is None:
            return None
        agora = time.localtime()
        c["seq"] = int(c.get("seq", 0)) + 1
        quem = limpo(c.get("name") or c.get("username"), 60)
        alerta = {
            "seq": c["seq"],
            "maquinaId": mid,
            "time": time.strftime("%H:%M:%S", agora),
            "date": time.strftime("%d/%m/%Y", agora),
            "sourceIp": limpo(origem, 45) or "127.0.0.1",
            "mac": "",
            "so": "Simulador didatico - " + quem,
            "destMachine": maq["name"],
            "destIp": maq["ip"],
            "type": "SYN Flood",
            "port": str(porta),
            "syn": int(qtd),
        }
        alerta.update(extra or {})   # detalhes da simulacao (respostas, ping, local...)
        c["alertas"].append(alerta)
        del c["alertas"][:-MAX_ALERTAS]
        salvar_dados()
        return c["seq"]


def dados_json(c, desde=0):
    global PEDIDO_SYNC
    with trava_dados:
        pedir, PEDIDO_SYNC = PEDIDO_SYNC, False
        return {
            "sync": pedir,
            "ok": True,
            "maquinas": c["maquinas"],
            "locais": c.get("locais", []),
            "alertas": [a for a in c["alertas"] if a["seq"] > desde],
            "seq": int(c.get("seq", 0)),
        }


def ativos(recarregar=False):
    """Locais e PCs da conta ativa (a que usou o painel por ultimo), sem pedir senha."""
    global PEDIDO_SYNC
    if recarregar:
        PEDIDO_SYNC = True
    c = conta_ativa()
    if c is None:
        return {"ok": False, "erro": "SEM_CONTA"}
    with trava_dados:
        locais = list(c.get("locais", []))
        for m in c["maquinas"]:
            l = m.get("location")
            if l and l.lower() not in [x.lower() for x in locais]:
                locais.append(l)
        return {"ok": True, "conta": limpo(c.get("name") or c.get("username")), "locais": locais, "maquinas": c["maquinas"]}


# ======================================================================
# SIMULADOR didatico de SYN Flood
# ======================================================================
# Simulacao didatica de SYN Flood em duas etapas:
# 1) simular: testa o ping e monta o resultado (nada e gravado no Sentinela);
# 2) enviar: so entao os alertas sao criados na aba Alertas. Cancelar descarta tudo.
# Nenhum pacote SYN e enviado: so o ping de teste sai pela rede.


def versao_so():
    """Versao do sistema do PC virtual (ex.: Windows 11 - build 22631)."""
    if os.name == "nt":
        try:
            build = int(platform.version().split(".")[2])
            return "Windows %d - build %d" % (11 if build >= 22000 else 10, build)
        except Exception:
            return "Windows " + platform.release()
    return (platform.system() + " " + platform.release()).strip()


def pc_virtual():
    """O PC virtual: e de onde sai o ataque simulado. Tem nome, IP, MAC e versao."""
    return {"nome": "PC Virtual", "ip": S.get("meu_ip") or meu_ip(),
            "mac": mac_local().replace("-", ":"), "versao": versao_so()}


IP_OK = re.compile(r"^[0-9A-Za-z][0-9A-Za-z._:-]*$")
VALIDADE = 30 * 60          # simulacao nao enviada expira em 30 minutos
PENDENTES = {}


def _ping(ip):
    if not IP_OK.match(ip or ""):
        return False
    if os.name == "nt":
        args = ["ping", "-n", "2", "-w", "1000", ip]
    else:
        args = ["ping", "-c", "2", "-W", "1", ip]
    try:
        saida = subprocess.run(args, capture_output=True, text=True, creationflags=NOWIN, timeout=15).stdout
    except Exception:
        return False
    return bool(re.search(r"ttl=", saida, re.I))


def _ip_valido(ip):
    partes = (ip or "").split(".")
    return len(partes) == 4 and all(p.isdigit() and len(p) <= 3 and int(p) <= 255 for p in partes)


def _limpar_antigas():
    agora = time.time()
    for k in [k for k, v in PENDENTES.items() if agora - v["criado"] > VALIDADE]:
        PENDENTES.pop(k, None)


def simular(corpo):
    """Monta o resultado. NAO grava nada no Sentinela."""
    d = json.loads(corpo)
    conta = conta_ativa()
    if conta is None:
        return {"ok": False, "erro": "Nenhum PC encontrado. Abra o painel, entre e cadastre os PCs."}
    try:
        ids = {int(i) for i in (d.get("maquinas") or [])[:500]}
        qtd, porta = int(d.get("qtd")), int(d.get("porta"))
    except (TypeError, ValueError):
        return {"ok": False, "erro": "Confira os numeros digitados."}
    ip_digitado = str(d.get("ip") or "").strip()
    if ip_digitado and not _ip_valido(ip_digitado):
        return {"ok": False, "erro": "IP invalido. Use o formato 192.168.0.10."}
    if not ids and not ip_digitado:
        return {"ok": False, "erro": "Marque um PC ou digite um IP."}
    if not 1 <= qtd <= 1000000:
        return {"ok": False, "erro": "Pacotes: use um numero de 1 a 1.000.000."}
    if not 1 <= porta <= 65535:
        return {"ok": False, "erro": "Porta: use um numero de 1 a 65535."}
    exigir = bool(d.get("exigirPing"))

    # alvos: PCs marcados + o IP digitado (se for de um PC cadastrado, usa o cadastro)
    def _alvo(m, ip=None):
        return {"id": m["id"], "nome": m["name"], "ip": ip or m["ip"], "local": m.get("location") or "",
                "mac": m.get("mac") or "", "host": m.get("host") or "", "so": m.get("so") or ""}

    alvos = [_alvo(m) for m in conta["maquinas"] if m["id"] in ids]
    if ip_digitado and not any(a["ip"] == ip_digitado for a in alvos):
        cad = next((m for m in conta["maquinas"] if m["ip"] == ip_digitado), None)
        alvos.append(_alvo(cad, ip_digitado) if cad
                     else {"id": None, "nome": ip_digitado, "ip": ip_digitado, "local": "", "mac": "", "host": "", "so": ""})

    with ThreadPoolExecutor(max_workers=16) as ex:
        pings = list(ex.map(lambda a: _ping(a["ip"]), alvos))

    respostas = qtd * 80 // 100
    for a, resp in zip(alvos, pings):
        a["ping"] = resp
        a["enviar"] = resp or not exigir
        a["msg"] = "Sera enviado ao Sentinela." if a["enviar"] else "Sem resposta ao ping. Nao sera enviado."

    agora = time.localtime()
    pc = pc_virtual()
    sim = {"id": uuid.uuid4().hex[:10], "alvos": alvos, "qtd": qtd, "porta": porta, "respostas": respostas,
           "semResposta": qtd - respostas, "origem": pc["ip"] or "127.0.0.1", "pcvirtual": pc,
           "hora": time.strftime("%H:%M:%S", agora), "data": time.strftime("%d/%m/%Y", agora),
           "enviaveis": sum(1 for a in alvos if a["enviar"])}
    _limpar_antigas()
    PENDENTES[sim["id"]] = dict(sim, criado=time.time())
    return {"ok": True, "simulacao": sim}


def enviar_simulacao(corpo):
    """Cria os alertas no Sentinela a partir de uma simulacao pendente."""
    sim = PENDENTES.pop(str(json.loads(corpo).get("id") or ""), None)
    if sim is None:
        return {"ok": False, "erro": "Esta simulacao expirou. Simule de novo."}
    conta = conta_ativa()
    if conta is None:
        return {"ok": False, "erro": "Nenhum PC encontrado. Abra o painel e entre."}
    enviados = 0
    for a in sim["alvos"]:
        if not a["enviar"]:
            continue
        pc = sim["pcvirtual"]
        extra = {"simulado": True, "respostas": sim["respostas"], "semResposta": sim["semResposta"],
                 "ping": a["ping"], "local": limpo(a["local"]),
                 # PC virtual (quem ataca)
                 "mac": pc["mac"], "so": pc["versao"], "origemNome": limpo(pc["nome"]), "origemVersao": limpo(pc["versao"]),
                 # maquina atacada (dados do cadastro)
                 "destMac": limpo(a.get("mac", "")), "destHost": limpo(a.get("host", "")), "destSo": limpo(a.get("so", ""))}
        if registrar_alerta(conta, a["id"], sim["origem"], sim["porta"], sim["qtd"],
                                  {"name": a["nome"], "ip": a["ip"]}, extra):
            enviados += 1
    return {"ok": True, "enviados": enviados}


def cancelar(corpo):
    """Descarta a simulacao: nada e enviado ao Sentinela."""
    PENDENTES.pop(str(json.loads(corpo).get("id") or ""), None)
    return {"ok": True}


# ======================================================================
# SERVIDOR local (http://127.0.0.1:8765)
# ======================================================================
CABECALHOS_CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Private-Network": "true",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
}
LIMITE_CORPO = 4 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def responder(self, codigo, corpo=b"", tipo="application/json"):
        self.send_response(codigo)
        if corpo:
            self.send_header("Content-Type", tipo + ("; charset=utf-8" if tipo.startswith("text/") else ""))
        for nome, valor in CABECALHOS_CORS.items():
            self.send_header(nome, valor)
        self.end_headers()
        if corpo:
            self.wfile.write(corpo)

    def texto(self, txt):
        self.responder(200, txt.encode("utf-8"), "text/plain")

    def json(self, obj):
        self.responder(200, json.dumps(obj, ensure_ascii=False).encode("utf-8"))

    def conta(self, q):
        """Com user/hash confere a senha. Sem eles, usa a conta ativa do painel."""
        if q.get("user"):
            return autenticar(q.get("user"), q.get("hash"))
        c = conta_ativa()
        return (c, "") if c else (None, "SEM_CONTA")

    def do_GET(self):
        try:
            self._get()
        except Exception:
            self.responder(500, b'{"ok":false}')

    def _get(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        rota = u.path

        if rota.startswith("/cmd/"):
            enviar_comando(rota[5:])
            self.responder(200, b'{"ok":true}')
        elif rota == "/login":
            c, erro = autenticar(q.get("user"), q.get("hash"))
            self.texto("ERRO|" + erro if erro else resumo_login(c))
        elif rota == "/maquinas":
            c, erro = self.conta(q)
            self.texto("ERRO|" + erro if erro else maquinas_txt(c))
        elif rota == "/alerta":
            c, erro = self.conta(q)
            if erro:
                self.texto("ERRO|" + erro)
                return
            try:
                mid, porta, qtd = int(q.get("maquina", "")), int(q.get("porta", "")), int(q.get("qtd", ""))
                if not (1 <= porta <= 65535 and 1 <= qtd <= 1000000):
                    raise ValueError
            except ValueError:
                self.texto("ERRO|DADOS")
                return
            seq = registrar_alerta(c, mid, q.get("origem", ""), porta, qtd)
            self.texto("OK|%d" % seq if seq else "ERRO|MAQUINA")
        elif rota in ("/dados", "/alertas"):
            c, erro = autenticar(q.get("user"), q.get("hash"))
            if erro:
                self.json({"ok": False, "erro": erro})
                return
            try:
                desde = int(q.get("desde", "0"))
            except ValueError:
                desde = 0
            self.json(dados_json(c, desde))
        elif rota == "/simulador":
            pagina = os.path.join(PASTA, "simulador.html")
            with open(pagina, "rb") as f:
                self.responder(200, f.read(), "text/html")
        elif rota == "/pcvirtual":
            self.json(pc_virtual())
        elif rota == "/ativos":
            self.json(ativos(q.get("recarregar") == "1"))
        else:
            self.responder(200, json.dumps(S).encode())

    def do_POST(self):
        try:
            u = urlparse(self.path)
            tam = int(self.headers.get("Content-Length") or 0)
            if tam <= 0 or tam > LIMITE_CORPO:
                self.responder(400, b'{"ok":false}')
                return
            corpo = self.rfile.read(tam).decode("utf-8")
            if u.path == "/sincronizar":
                self.json({"ok": sincronizar(corpo)})
            elif u.path == "/simular":
                self.json(simular(corpo))
            elif u.path == "/enviar":
                self.json(enviar_simulacao(corpo))
            elif u.path == "/cancelar":
                self.json(cancelar(corpo))
            else:
                self.responder(400, b'{"ok":false}')
        except Exception:
            self.responder(400, b'{"ok":false}')

    def do_OPTIONS(self):
        self.responder(204)


def iniciar_servidor():
    ThreadingHTTPServer((HOST, PORTA), Handler).serve_forever()


# ======================================================================
# INICIO
# ======================================================================
def main():
    S["meu_ip"] = meu_ip()
    S["rede"] = ".".join(S["meu_ip"].split(".")[:3])
    carregar_progresso()
    carregar_dados()
    print("Seu IP:", S["meu_ip"], "| Rede:", S["rede"] + ".0/24")
    print("Scanner pronto em http://127.0.0.1:%d (Ctrl+C para sair)" % PORTA)
    threading.Thread(target=loop_comandos, daemon=True).start()
    iniciar_servidor()


if __name__ == "__main__":
    main()
