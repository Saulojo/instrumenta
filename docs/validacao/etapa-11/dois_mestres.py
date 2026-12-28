"""Critério 3 da Etapa 11 com um mestre independente (pymodbus 3.16.2), em cerca de 20 s.

Dois clientes Modbus, com IPs de origem diferentes, na mesma planta: malhas divididas (sem aviso), disputa pela mesma
válvula (aviso no log) e um terceiro mestre que ninguém aceitou. Uso, com o servidor em http://127.0.0.1:5080 (ou no
endereço dado):

    python docs/validacao/etapa-11/dois_mestres.py [http://127.0.0.1:5080]
"""

import csv
import http.cookiejar
import io
import json
import sys
import time
import urllib.request

from pymodbus.client import ModbusTcpClient
from pymodbus.exceptions import ModbusException

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:5080") + "/api/plants"
browser = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(method, path="", body=None):
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    with browser.open(request) as response:
        text = response.read().decode("utf-8-sig")
    return text


def master(port, address):
    client = ModbusTcpClient("127.0.0.1", port=port, source_address=(address, 0), timeout=2, retries=0)
    assert client.connect()
    return client


def authors(plant):
    return {w["address"]: w["author"] for w in json.loads(call("GET", f"/{plant}/modbus/writes")) if w["area"] == "holding-register"}


def events(plant, kind):
    return [row for row in csv.DictReader(io.StringIO(call("GET", f"/{plant}/log.csv"))) if row["event"] == kind]


plant = json.loads(call("POST", body={"scenarioId": "caldeira"}))
plant_id, port = plant["id"], plant["modbusPort"]
try:
    for ip in ("127.0.0.1", "127.0.0.2"):
        call("POST", f"/{plant_id}/modbus/masters", {"address": ip})
    first, second = master(port, "127.0.0.1"), master(port, "127.0.0.2")

    for n in range(30):  # 3 s: cada um na sua malha, os dois com heartbeat
        assert not first.write_register(0, 15000 + n).isError()
        assert not second.write_register(1, 9000 + n).isError()
        first.write_register(10, n)
        second.write_register(10, n)
        time.sleep(0.1)
    print("malhas divididas: autores", authors(plant_id), "| avisos:", len(events(plant_id, "write-conflict")))
    assert authors(plant_id)[0] == "127.0.0.1" and authors(plant_id)[1] == "127.0.0.2"
    assert not events(plant_id, "write-conflict")

    for n in range(30):  # 3 s: os dois na válvula de água
        first.write_register(0, 15000)
        second.write_register(0, 20000)
        time.sleep(0.1)
    conflicts = events(plant_id, "write-conflict")
    print("disputa por FV-101:", [(c["count"], c["details"]) for c in conflicts])
    assert len(conflicts) == 1 and "first=127.0.0.1; second=127.0.0.2" in conflicts[0]["details"]

    # Sem autorização, o terceiro mestre conecta mas não comanda, mesmo no modo padrão: o pareamento segura.
    third = master(port, "127.0.0.3")
    try:
        third.write_register(0, 1234)
        raise AssertionError("o terceiro mestre foi atendido sem ser aceito")
    except ModbusException as error:
        print("mestre sem aceite:", type(error).__name__, "| FV-101 continua em", second.read_holding_registers(0).registers)
    assert second.read_holding_registers(0).registers == [20000]
    for client in (first, second, third):
        client.close()
    print("ok")
finally:
    call("DELETE", f"/{plant_id}")
