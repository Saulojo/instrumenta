"""Ensaio de queda da Etapa 12B (critério 5): mata o servidor à força no meio da compactação, várias vezes, e confere
que nenhum ensaio se perdeu, mudou ou ficou em dobro. Sem banco: só a pasta das gravações.

Uso: python queda.py <Instrumenta.Server.dll ou executável> <gravação .csv de exemplo> <pasta nova> [quedas]
"""

import gzip
import hashlib
import os
import pathlib
import random
import subprocess
import sys
import time
import uuid

server, sample, folder = sys.argv[1], pathlib.Path(sys.argv[2]).read_bytes(), pathlib.Path(sys.argv[3])
kills = int(sys.argv[4]) if len(sys.argv) > 4 else 20
folder.mkdir(parents=True)
random.seed(12)

original = {}
for n in range(40):
    # Tamanhos variados, alguns cortados no meio de uma linha, como numa queda durante a gravação.
    content = sample[: random.randrange(len(sample) // 100, len(sample) // 5)]
    name = f"{uuid.uuid4().hex}.csv"
    (folder / name).write_bytes(content)
    original[name] = hashlib.sha256(content).hexdigest()


def start(cpu):
    command = ["dotnet", server] if server.endswith(".dll") else [server]
    return subprocess.Popen(
        [*command, "--urls", "http://127.0.0.1:5391"],
        cwd=os.path.dirname(os.path.abspath(server)),
        env={
            **os.environ,
            "Accounts__ConnectionString": "",
            "Simulation__Instances__RecordingDirectory": str(folder.resolve()),
            "Simulation__Instances__RecordingCompaction__StartDelay": "00:00:00",
            "Simulation__Instances__RecordingCompaction__MaxCpuFraction": str(cpu),
        },
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def check(when):
    """Cada ensaio existe em pelo menos uma forma inteira; o CSV, se está lá, é o original."""
    for name, digest in original.items():
        csv, compressed = folder / name, folder / (name + ".gz")
        assert csv.exists() or compressed.exists(), f"{when}: {name} se perdeu"
        if csv.exists():
            assert hashlib.sha256(csv.read_bytes()).hexdigest() == digest, f"{when}: {name} mudou"
        if compressed.exists():
            assert hashlib.sha256(gzip.decompress(compressed.read_bytes())).hexdigest() == digest, f"{when}: {name}.gz não confere"


in_the_middle = 0
for n in range(kills):
    process = start(0.5)
    deadline = time.time() + 20
    while not list(folder.glob("*.tmp")) and list(folder.glob("*.csv")) and time.time() < deadline:
        time.sleep(0.002)
    time.sleep(random.uniform(0, 0.6))
    process.kill()
    process.wait()
    left = len(list(folder.glob("*.tmp")))
    in_the_middle += left
    check(f"queda {n + 1}")
    print(f"queda {n + 1}: {len(list(folder.glob('*.gz')))} compactados, {len(list(folder.glob('*.csv')))} em CSV, {left} pela metade")

process = start(1)
deadline = time.time() + 60
while (list(folder.glob("*.csv")) or list(folder.glob("*.tmp"))) and time.time() < deadline:
    time.sleep(0.05)
process.kill()
process.wait()
check("no fim")
names = sorted(p.name for p in folder.iterdir())
assert names == sorted(n + ".gz" for n in original), names
assert in_the_middle > 0, "nenhuma queda pegou uma compactação no meio"
print(f"{kills} quedas, {in_the_middle} no meio de uma compactação: os {len(original)} ensaios estão inteiros, uma vez cada.")
