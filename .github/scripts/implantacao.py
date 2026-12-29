#!/usr/bin/env python3
"""Ensaio da implantação no CI (Etapa 10), como root num Ubuntu 24.04 descartável, igual ao da VM.

Instala com deploy/instalar.sh e o pacote com deploy/atualizar.sh, cria uma conta e uma planta salva pelo site
(HTTPS do Caddy), faz o backup com o envio a um "Azure" de mentira, muda o banco e restaura. Confere que a conta e a
planta voltam iguais, que o banco não escuta na rede e que a restauração não troca um banco com contas sem pedir.
Grava também um ensaio e confere que ele é compactado, baixado igual, descompactado para voltar de versão e excluído
(Etapa 12B).

Uso: sudo python3 .github/scripts/implantacao.py <pacote .tar.gz>
"""

import email
import email.policy
import glob
import http.cookiejar
import http.server
import json
import os
import re
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

SITE = "https://localhost"
PASSWORD = "uma frase de teste"  # valor de teste, num servidor que some com o CI
MAILS = "/var/lib/instrumenta/emails"
SETTINGS = "/etc/instrumenta/instrumenta.env"
RECORDINGS = "/var/lib/instrumenta/recordings"
CADDYFILE = "deploy/caddy/Caddyfile"
uploads: dict[str, bytes] = {}


class FakeAzure(http.server.BaseHTTPRequestHandler):
    """Aceita só o que o Put Blob aceita com uma assinatura de criação: blob novo, com o tipo no cabeçalho."""

    def do_PUT(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        path, _, query = self.path.partition("?")
        ok = query == "sv=teste&sig=a%2Fb%3D" and self.headers["x-ms-blob-type"] == "BlockBlob" and path not in uploads
        if ok:
            uploads[path] = body
        self.send_response(201 if ok else 403)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        pass


def run(*command, check=True, **env):
    print("$", *command, flush=True)
    return subprocess.run(command, check=check, env={**os.environ, **env})


def output(*command):
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout


class Browser:
    def __init__(self):
        context = ssl._create_unverified_context()  # certificado interno do Caddy para localhost
        self._open = urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=context),
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
        ).open

    def call(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(SITE + path, data, {"Content-Type": "application/json", "Origin": SITE}, method=method)
        try:
            with self._open(request, timeout=20) as response:
                content = response.read()
                return response.status, json.loads(content) if content else None
        except urllib.error.HTTPError as error:
            return error.code, None

    def download(self, path):
        with self._open(SITE + path, timeout=20) as response:
            content = response.read()
            assert int(response.headers["Content-Length"]) == len(content), response.headers
            return content

    def ok(self, method, path, body=None):
        status, content = self.call(method, path, body)
        assert status < 300, f"{method} {path}: {status}"
        return content

    def sign_up(self, address):
        self.ok("POST", "/api/account/register", {"email": address, "displayName": "Teste", "password": PASSWORD})
        for _ in range(50):
            for file in glob.glob(MAILS + "/*.eml"):
                with open(file, "rb") as source:
                    message = email.message_from_binary_file(source, policy=email.policy.default)
                link = re.search(r"#id=([^&\s]+)&code=(\S+)", message.get_body(("plain",)).get_content())
                if message["To"] == address and link:
                    code = urllib.request.unquote(link[2])
                    self.ok("POST", "/api/account/confirm-email", {"accountId": link[1], "code": code})
                    return self.log_in(address)
            time.sleep(0.2)
        raise AssertionError("o e-mail de confirmação não chegou")

    def log_in(self, address):
        self.ok("POST", "/api/account/login", {"email": address, "password": PASSWORD, "remember": False})

    def plants(self):
        return self.ok("GET", "/api/account/export")["plants"]


def wait_for_accounts():
    for _ in range(120):
        try:
            if Browser().ok("GET", "/api/account/session")["accounts"] == "enabled":
                return
        except (AssertionError, OSError):
            pass
        time.sleep(0.5)
    run("journalctl", "-u", "instrumenta", "-u", "caddy", "-n", "80", "--no-pager", check=False)
    raise AssertionError("as contas não ficaram prontas")


def wait_for_file(path):
    for _ in range(100):
        if os.path.exists(path):
            return
        time.sleep(0.2)
    raise AssertionError(f"{path} não apareceu; há {os.listdir(RECORDINGS)}")


def check_compaction(ana):
    """Um ensaio terminado é compactado; o roteiro de volta o devolve em CSV; excluir a planta não deixa nada."""
    plant = ana.ok("POST", "/api/plants", {"scenarioId": "caldeira", "name": "Com ensaio", "record": True})
    url = f"/api/plants/{plant['id']}"
    csv = f"{RECORDINGS}/{plant['id'].replace('-', '')}.csv"
    time.sleep(2)
    ana.ok("POST", url + "/hibernate")
    wait_for_file(csv + ".gz")
    (trial,) = ana.ok("GET", url + "/trials")
    content = ana.download(f"{url}/trials/{trial['id']}")
    assert content.startswith(b"#format=") and len(content) == trial["sizeBytes"], trial
    assert not os.path.exists(csv) and os.path.getsize(csv + ".gz") < len(content)
    owner = os.stat(csv + ".gz").st_uid

    # Antes de voltar à versão anterior, que só vê CSV. Aqui a mesma versão sobe de novo, e volta a compactar.
    run("deploy/descompactar-ensaios.sh")
    assert run("systemctl", "is-active", "--quiet", "instrumenta", check=False).returncode != 0, "o serviço devia estar parado"
    assert os.listdir(RECORDINGS) == [os.path.basename(csv)], os.listdir(RECORDINGS)
    assert os.stat(csv).st_uid == owner
    with open(csv, "rb") as file:
        assert file.read() == content
    run("systemctl", "start", "instrumenta")
    wait_for_accounts()
    wait_for_file(csv + ".gz")
    assert ana.download(f"{url}/trials/{trial['id']}") == content

    ana.ok("DELETE", url)
    assert os.listdir(RECORDINGS) == [], os.listdir(RECORDINGS)


def install_again():
    run("deploy/instalar.sh", "localhost", "127.0.0.1", "velho.localhost", REDE_SSH="any")


def redirect(host, path):
    """Para onde o Caddy manda quem chega por um nome antigo."""
    return output(
        "curl", "-sk", "--retry", "10", "--retry-all-errors", "--retry-delay", "1", "--resolve", f"{host}:443:127.0.0.1",
        "-o", "/dev/null", "-w", "%{redirect_url}", f"https://{host}{path}")


def listen_only_on_loopback():
    """O Caddy do ensaio escuta só em 127.0.0.1. Parte das máquinas do GitHub tem o proxy de saída deles em 127.0.0.2:443, e
    com ele o Caddy não consegue a porta em todos os endereços, como faz na VM (falhas alternadas em 29/12/2026)."""
    with open(CADDYFILE, encoding="utf-8") as file:
        config = file.read()
    assert config.count("\n{\n\tservers {") == 1, config
    with open(CADDYFILE, "w", encoding="utf-8") as file:
        file.write(config.replace("\n{\n\tservers {", "\n{\n\tdefault_bind 127.0.0.1\n\tservers {"))


def main():
    package = os.path.abspath(sys.argv[1])
    listen_only_on_loopback()
    run("deploy/instalar.sh", "velho.localhost", "127.0.0.1", REDE_SSH="any")
    # A configuração fica como a de uma VM instalada antes das contas; a segunda instalação completa e troca o domínio.
    with open(SETTINGS, encoding="utf-8") as file:
        settings = file.read()
    with open(SETTINGS, "w", encoding="utf-8") as file:
        file.write(settings.partition("# Contas e plantas salvas")[0])
    install_again()
    with open(SETTINGS, encoding="utf-8") as file:
        settings = file.read()
    assert settings.count("Accounts__ConnectionString=Host=") == 1 and "DOMINIO" not in settings, settings
    assert "\nAccounts__PublicUrl=https://localhost\n" in settings, settings
    with open(SETTINGS, "a", encoding="utf-8") as file:
        file.write(f"\nAccounts__Mail__PickupDirectory={MAILS}\n")
        file.write("Simulation__Instances__RecordingCompaction__StartDelay=00:00:01\n")
    azure = http.server.ThreadingHTTPServer(("127.0.0.1", 9000), FakeAzure)
    threading.Thread(target=azure.serve_forever, daemon=True).start()
    with open("/etc/instrumenta/backup.env", "a", encoding="utf-8") as file:
        file.write("\nBACKUP_AZURE_URL=http://127.0.0.1:9000/copias?sv=teste&sig=a%2Fb%3D\n")
    run("deploy/atualizar.sh", package)
    wait_for_accounts()
    install_again()  # pode ser repetido
    wait_for_accounts()
    assert redirect("velho.localhost", "/plantas?a=1") == "https://localhost/plantas?a=1"

    run("systemctl", "restart", "postgresql@16-main")  # as conexões do servidor morrem; o próximo pedido tem de funcionar
    listening = output("ss", "-ltnH")
    assert ":5432 " not in listening, listening

    ana = Browser()
    ana.sign_up("ana@exemplo.org")
    check_compaction(ana)
    plant = ana.ok("POST", "/api/plants", {"scenarioId": "caldeira", "name": "Bancada 3"})
    time.sleep(2)
    ana.ok("POST", f"/api/plants/{plant['id']}/hibernate")
    before = ana.plants()
    assert len(before) == 1 and before[0]["state"], before

    # Uma cópia vencida (a de 8 dias sai) e a de hoje.
    old = "/var/backups/instrumenta/instrumenta-20000101T000000Z.dump"
    run("install", "-o", "instrumenta", "-m", "600", "/dev/null", old)
    run("touch", "-d", "8 days ago", old)
    known = set(glob.glob("/var/backups/instrumenta/*.dump"))
    run("systemctl", "start", "instrumenta-backup")
    assert not os.path.exists(old)
    (backup,) = set(glob.glob("/var/backups/instrumenta/*.dump")) - known
    with open(backup, "rb") as file:
        assert uploads["/copias/" + os.path.basename(backup)] == file.read()
    log = output("journalctl", "-u", "instrumenta-backup", "--no-pager")
    assert "Cópia enviada ao Azure" in log and "sig=" not in log, log
    assert "instrumenta-backup.timer" in output("systemctl", "list-timers", "--no-pager")

    # Depois do backup: outra conta, e a planta excluída.
    Browser().sign_up("bia@exemplo.org")
    ana.ok("DELETE", f"/api/plants/{plant['id']}")
    assert ana.plants() == []

    assert run("deploy/restaurar.sh", backup, check=False).returncode == 1, "trocou um banco com contas sem pedir"
    run("deploy/restaurar.sh", backup, SUBSTITUIR="1")
    wait_for_accounts()
    again = Browser()
    again.log_in("ana@exemplo.org")
    assert again.plants() == before, "a planta restaurada difere da gravada"
    opened = again.ok("POST", f"/api/plants/{plant['id']}/open", {"fromStart": False})
    assert opened["modbusPort"] == plant["modbusPort"], opened
    status, _ = Browser().call("POST", "/api/account/login", {"email": "bia@exemplo.org", "password": PASSWORD, "remember": False})
    assert status == 401, status

    # Banco parado: o site continua, só com visitantes, e volta sozinho.
    run("systemctl", "stop", "postgresql@16-main")
    visitor = Browser()
    assert visitor.ok("GET", "/api/account/session")["accounts"] == "unavailable"
    visitor.ok("POST", "/api/plants", {"scenarioId": "caldeira"})
    run("systemctl", "start", "postgresql@16-main")
    wait_for_accounts()
    print("Implantação, backup e restauração conferidos.")


main()
