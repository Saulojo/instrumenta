"""Critério 6 da Etapa 11, o caso que a presença não vê na hora: a rede cai e a página não se despede.

Abre o WebSocket de uma planta por um socket cru e para de responder (nem pong, nem fechamento), como um computador que
perdeu a rede. Mede em quanto tempo o servidor deixa de contar essa página. Uso:

    python docs/validacao/etapa-11/conexao_morta.py [http://127.0.0.1:5080]
"""

import base64
import json
import os
import socket
import struct
import sys
import time
import urllib.parse
import urllib.request

base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5080"
site = urllib.parse.urlparse(base)


def frame(text):
    data, mask = text.encode(), os.urandom(4)
    assert len(data) < 126
    return struct.pack("!BB", 0x81, 0x80 | len(data)) + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data))


def call(method, path, body=None, cookie=None):
    headers = {"Content-Type": "application/json", **({"Cookie": cookie} if cookie else {})}
    request = urllib.request.Request(base + path, data=body and json.dumps(body).encode(), method=method, headers=headers)
    with urllib.request.urlopen(request) as response:
        return response.read(), response.headers.get("Set-Cookie", "").split(";")[0]


text, cookie = call("POST", "/api/plants", {"scenarioId": "caldeira"})
plant = json.loads(text)["id"]
pages = lambda: json.loads(call("GET", "/api/plants", cookie=cookie)[0])[0]["clientCount"]
try:
    dead = socket.create_connection((site.hostname, site.port))
    key = base64.b64encode(os.urandom(16)).decode()
    dead.sendall(
        f"GET /api/plants/{plant}/ws HTTP/1.1\r\nHost: {site.netloc}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\nCookie: {cookie}\r\n\r\n".encode()
    )
    assert b"101" in dead.recv(4096).split(b"\r\n")[0]
    dead.sendall(frame(json.dumps({"type": "hello", "protocolVersion": 6})))
    start = time.monotonic()
    while pages() != 1:
        assert time.monotonic() - start < 5, "a página não chegou a ser contada"
        time.sleep(0.05)
    start = time.monotonic()
    while pages() == 1:
        assert time.monotonic() - start < 40, "a conexão morta não foi percebida em 40 s"
        time.sleep(0.1)
    print(f"conexão morta percebida em {time.monotonic() - start:.1f} s")
finally:
    call("DELETE", f"/api/plants/{plant}", cookie=cookie)
