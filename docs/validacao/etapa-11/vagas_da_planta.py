"""D86: um IP que ninguém aceitou não consegue ocupar as vagas de conexão da planta. Uso, com o servidor no ar:

    python docs/validacao/etapa-11/vagas_da_planta.py [http://127.0.0.1:5080]

Antes da correção, 8 conexões de 127.0.0.9 bastavam para o mestre autorizado deixar de ser atendido.
"""

import http.cookiejar
import json
import socket
import sys
import time
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5080") + "/api/plants"
browser = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
READ_LEVEL = bytes([0, 1, 0, 0, 0, 6, 1, 4, 0, 0, 0, 1])


def call(method, path="", body=None):
    data = body and json.dumps(body).encode()
    return browser.open(urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})).read()


plant = json.loads(call("POST", body={"scenarioId": "caldeira"}))


def connect(address):
    return socket.create_connection(("127.0.0.1", plant["modbusPort"]), timeout=2, source_address=(address, 0))


def is_served(connection):
    try:
        connection.sendall(READ_LEVEL)
        return len(connection.recv(64)) > 0
    except OSError:
        return False


try:
    call("POST", f"/{plant['id']}/modbus/masters", {"address": "127.0.0.1"})
    intruder = [connect("127.0.0.9") for _ in range(50)]
    time.sleep(0.5)
    masters = [connect("127.0.0.1") for _ in range(8)]
    served = sum(is_served(m) for m in masters)
    waiting = [c for c in json.loads(call("GET", f"/{plant['id']}/modbus"))["connections"] if not c["authorized"]]
    print(f"50 conexões de um IP não aceito: {len(waiting)} em espera; mestre autorizado atendido em {served} de 8 conexões")
    assert served == 8 and len(waiting) == 2
finally:
    call("DELETE", f"/{plant['id']}")
