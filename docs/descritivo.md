# Instrumenta — Descritivo do Projeto

Nov 9, 2026 · @Saulo

## Visão geral e objetivo

O Instrumenta é um simulador de plantas industriais de processo contínuo que roda no navegador. Ele serve ao ensino e à pesquisa em automação, instrumentação e controle, e nasce como projeto de iniciação científica.

O usuário abre o site e encontra uma planta em 3D, navegável em primeira pessoa e, opcionalmente, em realidade virtual. A planta não tem controle interno: quem a controla é qualquer mestre Modbus TCP escolhido pelo usuário: um CLP real, o PLCSIM Advanced (TIA Portal), um softPLC como CODESYS ou OpenPLC, um SCADA, um script ou, na Fase 4, o editor Ladder do próprio site. Os instrumentos simulados falam HART e podem ser configurados pelo PACTware ou por um configurador no próprio site.

Várias pessoas podem operar a mesma planta ao mesmo tempo, e professores acompanham ao vivo as plantas das suas turmas. Neste documento, “CLP” e “mestre” se referem a qualquer um desses controladores.

**Princípios que guiam todas as decisões**

1. **Zero instalação:** o usuário só abre o site. Nada do projeto é instalado no PC dele; as ferramentas que ele já usa (TIA Portal, CODESYS, PACTware) ficam à parte.
2. **Aberto a todos:** qualquer pessoa, de dentro ou de fora da universidade, pode usar, com ou sem conta.
3. **Simulação autoritativa no servidor:** a física roda no servidor. O navegador só mostra a planta e envia comandos.
4. **Independente de fabricante:** a planta fala Modbus TCP e HART padrão, sem depender de um CLP ou software específico.
5. **Comportamento de planta real:** o controle vem de fora, os sinais têm escala de instrumento (4–20 mA) e os instrumentos têm faixa, amortecimento e falhas.
6. **Determinismo e validação:** mesmas entradas geram as mesmas saídas, e cada modelo é validado contra referências.
7. **Cenários orientados a dados:** uma planta nova é um pacote de arquivos (modelo 3D + descrição), não código novo.
8. **Multilíngue:** a interface segue o idioma do navegador (português, inglês e espanhol no início).

**Público:** qualquer pessoa interessada em automação e controle de processos: estudantes, professores, profissionais e autodidatas, em aulas ou por conta própria. O primeiro uso será nas aulas de laboratório da faculdade.

**Visão de futuro:** vários cenários; editor de Ladder e FBD no estilo do TIA Portal dentro do site, com um soft-PLC rodando no servidor; versões como aplicativo (PWA, Meta Quest Store, desktop).

## Origem e estado atual

O projeto é feito do zero, com nova arquitetura, a partir da experiência com o protótipo em Unity do repositório [Saulojo/IC\_Proccess\_Simulation](https://github.com/Saulojo/IC_Proccess_Simulation). Do protótipo, só os modelos 3D são aproveitados; o código serve apenas como referência de lições aprendidas. O protótipo também não rodaria na web: usa HDRP, sem suporte a navegador, e um servidor Modbus com sockets e threads, que o navegador não permite.

**O que vem do protótipo**

| Item do protótipo | Situação no novo projeto |
| --- | --- |
| Modelos 3D no Blender: tubulão, válvula borboleta, sensor de vazão, bomba, planta final texturizada (`Assets/Models`) | Aproveitados: exportados para glTF (.glb) |
| Código C#: RK4, atuadores, tanque, imagem de I/O, servidor Modbus (branch Modbus-Protocol) e trabalho em HART (branch HART-Protocol) | Não aproveitado. Serve só como referência; tudo é escrito do zero, com testes desde o início |
| Cenas, shaders, VFX e scripts da Unity | Não aproveitados |

**Problemas conhecidos do protótipo, que não devem ser repetidos**

- `WaterTankPlant.Step()` força `Pump.Target = 1.0` a cada passo, o que torna a bomba incomandável e faz falhar o teste de nível decrescente.
- O servidor Modbus nunca foi ligado à planta: os comandos vêm só do Inspector e as medições nunca são publicadas.
- A simulação depende do `FixedUpdate` da Unity, em vez de um passo fixo próprio.
- A imagem de I/O reserva os 65.536 endereços de cada área (cerca de 400 KB por planta), em vez de se dimensionar pelo mapa de I/O.

**Estado atual do novo projeto:** Etapas 1 a 8, D1, D2, 9A, N, 10, 11, 12 e 12B concluídas. **Marco 1 (MVP) atingido em 17/12/2026:** o site está no ar em <https://instrumentalab.com>, numa VM do Azure for Students (Chile Central, B2ats v2 com 1 GiB), e um mestre real (CODESYS) controla a caldeira pela internet; a VM aguenta uns 200 plantas com mestre, com a memória como gargalo (quebra com 400). (Etapa 2 em 15/11/2026, com o portão do HART em A, confirmado como definitivo em 17/12/2026 com o tempo de resposta medido pela internet na Etapa 9A; Etapas 3 e 4 em 15/11/2026; Etapa 5 em 17/11/2026, com o servidor do laboratório passando a Windows pela D10; Etapa 6 em 17/11/2026, validada com `pymodbus` e CODESYS, e com o teste com CLP real retirado do plano; Etapa 7 em 19/11/2026, com o reinício da planta trazido da Etapa 8; Etapa 8 em 20/11/2026; Etapa D1 em 25/11/2026, com o protótipo aprovado pelo orientador e o teste com usuários retirado do plano pela D51; Etapa D2 em 02/12/2026, com o catálogo numa página própria em vez do Storybook, pela D52, e a documentação de uso no próprio site, pela D58). Etapa 9 replanejada em 21/11/2026, em 9A e 9B, com o servidor numa VM Linux pela D10, de novo em 02/12/2026: a VM passa à Oracle Cloud (D10 alterada), a 9A (implantação na nuvem) vira o Marco 1 e deixa de esperar o PC do laboratório, e a 9B (PC do laboratório) fica opcional; e em 16/12/2026: sem conta de pessoa física na Oracle no Brasil, o desenvolvimento usa uma VM do Azure for Students, e a hospedagem permanente vira a Etapa 9C, antes da abertura pública (D10 alterada de novo). Nome do projeto trocado para Instrumenta em 16/12/2026 (D60) e logotipo escolhido em 21/12/2026 (D61); a troca no código e no site é a Etapa N, depois da 9A e antes da 10. Etapa 9A concluída em 17/12/2026. Etapa N concluída em 21/12/2026: nome e logotipo trocados no código, no site, no repositório do GitHub (`Saulojo/instrumenta`, com o endereço antigo redirecionando) e na VM, reinstalada pelo roteiro com os nomes novos, o mesmo domínio e o mesmo certificado; gravações e preferências do nome antigo continuam valendo (D62). Em 21/12/2026, depois da Etapa N, o determinismo passou a valer entre Windows, Linux x64 e Linux ARM64, com log e exponencial próprios no núcleo e gravações no formato 2 (D63). Etapa 10 concluída em 28/12/2026: contas por e-mail e GitHub, plantas salvas que hibernam e retomam, modo visitante com prazo, backup diário e domínio próprio `instrumentalab.com`, na VM (D64 a D78). Etapa 11 concluída em 28/12/2026: plantas compartilhadas por código e por e-mail, sem papéis, com presença, log com o autor de cada ação em CSV, aviso de conflito entre mestres e vagas de conexão reservadas aos mestres autorizados (D79 a D86); publicada na VM no mesmo dia. Etapa 12 concluída em 28/12/2026: turmas com equipes e atividades, painel do professor ao vivo, observação sem comandar, falhas de instrumento e distúrbios injetados em uma ou em todas as plantas (também nas fechadas, que recebem ao abrir) e exportação dos ensaios da turma, com 100 alunos simulados medidos na VM (D87 a D97); publicada na VM no mesmo dia. Etapa 12B concluída em 28/12/2026: ensaios terminados compactados em segundo plano, em 25% do tamanho numa aula simulada de 20 minutos com 30 alunos, sem mudar o que se baixa (D98 a D101); publicada na VM no mesmo dia, com a volta de versão ensaiada. Em 28/12/2026, a Etapa 9C (hospedagem permanente) e a Etapa 13 (abertura pública), que depende dela, passaram para o fim do projeto; a obtenção da hospedagem está em andamento (D102). Etapa 14 (planta em 3D) replanejada em 28/12/2026 em seis subetapas, 14A a 14F, com a água, o fluxo e a vista em corte trazidos da Etapa 20 (D103 a D107). Etapa 14A em validação desde 29/12/2026, com boa parte da 14B já feita (modelos fiéis, galpão moderno e quadro elétrico): falta o roteiro manual do autor. Atualize esta linha ao concluir cada etapa do Plano de Desenvolvimento (ex.: “Etapa 3 concluída em dd/mm/aaaa; Etapa 4 em andamento”).

## Requisitos

A Fase 1 entrega o essencial: uma planta controlada por qualquer mestre Modbus, via site, sem instalar nada. A Fase 2 abre a plataforma ao público, com contas, compartilhamento e turmas; a Fase 3 traz fidelidade e imersão; a Fase 4, a programação de CLP no navegador.

**Funcionais**

| ID | Requisito | Fase |
| --- | --- | --- |
| RF01 | Carregar uma planta a partir de um pacote de cenário (modelo 3D, descrição JSON, mapa de I/O, instrumentos). Primeiro cenário: caldeira. | Fase 1 (MVP) |
| RF02 | Simular em tempo real, com passo fixo de 10 ms, no servidor. | Fase 1 (MVP) |
| RF03 | Dar a cada planta em execução um servidor Modbus TCP próprio, compatível com qualquer mestre (CLP real, PLCSIM Advanced, CODESYS, OpenPLC, SCADA, script). | Fase 1 (MVP) |
| RF04 | IHM web: valores ao vivo, tendências, alarmes, comando de distúrbios e estado da conexão do mestre. | Fase 1 (MVP) |
| RF05 | Configurações da planta (Unit ID, formato analógico, watchdog etc.) e monitor de comunicação: registradores ao vivo, log e valores forçados. | Fase 1 (MVP) |
| RF06 | Atender pelo menos 30 plantas simultâneas e isoladas. | Fase 1 (MVP) |
| RF07 | Exportar o ensaio em CSV (comandos e medições) e reproduzir um ensaio gravado. | Fase 1 (MVP) |
| RF08 | Contas (e-mail e login social), plantas salvas que retomam de onde pararam e modo visitante sem conta. | Fase 2 (Plataforma) |
| RF09 | Compartilhar uma planta, por e-mail ou por código, sem papéis (D46); várias pessoas e vários mestres operando a mesma planta. | Fase 2 (Plataforma) |
| RF10 | Turmas e painel do professor: ver as plantas dos alunos ao vivo e injetar falhas e distúrbios. | Fase 2 (Plataforma) |
| RF11 | Interface em português, inglês e espanhol, com o idioma detectado pelo navegador. | Fase 2 (Plataforma) |
| RF12 | Uso aberto a qualquer pessoa, com limites que protegem o servidor. | Fase 2 (Plataforma) |
| RF13 | Visualização 3D com navegação em primeira pessoa (teclado e mouse) e feedback visual do processo: água, fervura, vapor, fluxo e vista em corte. | Fase 3 (Imersão) |
| RF14 | Modelo realista de caldeira: pressão, nível com swell/shrink, geração de vapor. | Fase 3 (Imersão) |
| RF15 | Instrumentos HART com comandos universais e de prática comum, com efeito real na planta. | Fase 3 (Imersão) |
| RF16 | Acesso HART pelo configurador do site e pelo PACTware, conforme o portão de decisão da Etapa 2. | Fase 3 (Imersão) |
| RF17 | Realidade virtual opcional via WebXR (ex.: Meta Quest). | Fase 3 (Imersão) |
| RF18 | Soft-PLC no servidor executando programas IEC 61131-3 em Ladder e FBD. | Fase 4 (CLP web) |
| RF19 | Editor de Ladder e FBD no navegador, salvando em PLCopen XML. | Fase 4 (CLP web) |
| RF20 | Aplicativos: PWA, Meta Quest Store e desktop com servidor embutido. | Extensão |

**Não funcionais (valem em todas as fases)**

| ID | Requisito | Critério verificável |
| --- | --- | --- |
| RNF01 | Zero instalação | Um usuário novo, de qualquer rede, controla a planta usando só Chrome ou Edge atuais e um mestre Modbus próprio (e o navegador do Quest, para VR). |
| RNF02 | Determinismo | Mesmas entradas no mesmo tempo simulado geram estado e medições idênticos bit a bit, em qualquer plataforma suportada (Windows x64, Linux x64 e Linux ARM64) (teste com hash do estado e das saídas, com referências fixas no CI; D63). |
| RNF03 | Realismo validado | Propriedades da água conferidas com as tabelas de verificação da IAPWS-IF97; caldeira conferida com Åström & Bell (2000) e com uma implementação de referência independente. |
| RNF04 | Desempenho | Física a 100 Hz por planta; estado enviado ao cliente a 20–30 Hz; 30 plantas usando menos de 50% de um núcleo; cliente ≥ 60 fps em notebook de referência e ≥ 72 fps no Quest. |
| RNF05 | Tempo real | Deriva entre tempo simulado e tempo de relógio < 0,1%; um comando Modbus que chega ao servidor vale no passo seguinte (≤ 10 ms). |
| RNF06 | Segurança | Da internet, só a porta 443 e as faixas de portas de planta ficam acessíveis; conexões Modbus e HART-IP só valem após pareamento; limites de uso por conta e por IP. |
| RNF07 | Hardware modesto | Roda numa VM Linux com 4 GB de RAM e 4 núcleos virtuais (CPU de 2015 em diante). Durante o desenvolvimento, a hospedagem é uma VM do Azure for Students (D10: x64, 2 vCPU e 1 GiB, abaixo desta meta; o limite real é medido na Etapa 9A); a hospedagem permanente (Etapa 9C) deve atender a esta meta. Uma das candidatas é uma VM no PC do laboratório, com Windows 10 ou 11 como hospedeiro (recomendado PC com 16 GB, para sobrar memória ao uso do autor no Windows). Se a demanda crescer, a mesma implantação migra para uma VM maior, num servidor da universidade ou noutra nuvem. |
| RNF08 | Testabilidade | Núcleo sem dependência de rede ou interface; testes automatizados em Core, IO, Modbus e HART; CI verde para integrar. |
| RNF09 | Evolução segura | Protocolo cliente-servidor versionado; cenários validados por um esquema JSON; migrações de banco versionadas. |
| RNF10 | Privacidade (LGPD) | Dados pessoais mínimos; termos de uso e política de privacidade publicados; exportação e exclusão de conta funcionando. |
| RNF11 | Multilíngue | Nenhum texto de interface fora dos arquivos de idioma, e nenhuma chave de tradução faltando (verificado no CI). |
| RNF12 | Usabilidade e identidade visual | Interface projetada a partir de protótipo navegável aprovado pelo orientador (trilha de design; teste com usuários retirado em 25/11/2026, D51); contraste WCAG 2.2 AA nos temas claro e escuro; IHM segue a ISA-101 (cor reservada para estados anormais). |

## Decisões de arquitetura

A decisão central é a D01: a planta existe só no servidor, e todo o resto decorre dela. Para mudar qualquer decisão, registre a nova aqui, com data e motivo, antes de alterar o código.

| ID | Decisão | Motivo | Descartado |
| --- | --- | --- | --- |
| D01 | Simulação autoritativa no servidor; o cliente só desenha e faz efeitos cosméticos. | Modbus e HART exigem um servidor; abas em segundo plano congelam timers; todos veem o mesmo valor; a física é barata (\~0,7% de um núcleo por planta a 100 Hz, medido num modelo pesado). | Física no navegador (só num futuro modo demonstração, sem Modbus). |
| D02 | Backend em C# / .NET 10 LTS com ASP.NET Core; um único processo serve site, WebSocket, Modbus e HART-IP. | A equipe já conhece C#; tipagem forte; desempenho; bibliotecas Modbus maduras. | Python (tipagem fraca para um sistema grande), Node (física e rede numa thread), Rust/Go (curva de aprendizado). |
| D03 | Frontend em TypeScript com Vite; 3D com Babylon.js; interface 2D com React. | WebXR oficial no Babylon, WebGPU e WebGL2; IHM, painéis e editor Ladder são aplicações web 2D. | Unity Web (sem HDRP, VR por pacote comunitário, build pesado), three.js, Godot (C# sem exportação web), Unreal (sem web). |
| D04 | Cenários orientados a dados: glTF + `scenario.json` (componentes, ligações, parâmetros, mapa de I/O, instrumentos). | Cenário novo sem código novo; cenários testáveis sem 3D. | Uma classe C# por planta, como no protótipo. |
| D05 | Cliente e servidor conversam por WebSocket seguro (wss), com mensagens JSON versionadas; tipos TS gerados a partir do contrato em C#. | Simples de depurar; contrato único evita divergência. | Binário (MessagePack) por ora; pode vir se a banda exigir. |
| D06 | RK4 de passo fixo, dt = 10 ms; comandos aplicados no início do passo; ruído com semente fixa; unidades SI internas. | Determinismo e reprodutibilidade; comportamento igual ao ciclo de varredura de um CLP. | Passo variável ou ligado ao framerate. |
| D07 | Modbus TCP padrão, sem extensões de fabricante: uma porta por planta em execução (faixa configurável, padrão 15000–15999), Unit ID configurável, pareamento por IP confirmado no navegador, um ou vários mestres por planta. | Funciona com qualquer mestre (CLP, CODESYS, OpenPLC, SCADA, script) e isola as plantas mesmo atrás do mesmo IP público. | Unit ID como isolamento (editável, não isola); só IP de origem (falha com NAT). |
| D08 | Formato analógico escolhido por planta: 0–27648 (padrão, igual ao cartão Siemens), 0–10000, 0–32767 ou `float32` em unidades de engenharia. | O usuário escala no mestre como faria numa planta real, no formato do controlador que usa; a faixa HART altera o sinal. | Um único formato fixo. |
| D09 | (alterada em 14/11/2026) HART: núcleo de protocolo próprio, independente do transporte; configurador HART no site sempre disponível; PACTware primeiro pela serial: DTM de modem HART numa COM virtual (com0com) ligada ao navegador pela Web Serial, que só repassa bytes ao servidor pelo WebSocket. O escopo final segue o portão de decisão da Etapa 2 (resultados A, B ou C); HART-IP fica como extensão. **Resultado do portão: A, definitivo** (provisório em 15/11/2026; confirmado em 17/12/2026, na Etapa 9A). S1 a S8 atendidos. O S7 foi medido pela internet, com o servidor da prova na VM do Azure (Chile Central) atrás do Caddy e a página de ponte servida por HTTPS: resposta completa com mediana de 62,8 ms e máximo de 68 ms (100 de 100), contra cerca de 440 ms do time-out do DTM, e o PACTware leu e escreveu (amortecimento) pela internet. O PACTware fica, portanto, pela serial (com0com + Web Serial) também para quem acessa de fora, ao lado do configurador HART no site. Definido na prova: instrumento em HART 7; serial em 1200 baud, 8 bits, paridade ímpar, 1 stop bit, sem controle de fluxo; com0com 2.2.2.0 assinado, com a emulação de baud desligada. Evidências em `docs/validacao/etapa-02.md` e, do S7 pela internet, em `docs/validacao/etapa-09a/`. | Usa só ferramentas gratuitas (PACTware, DTM de modem HART, com0com) e o caminho que todo DTM de modem suporta; a Web Serial já funciona em ferramentas como o Teleplot; não abre portas extras no servidor nem exige pareamento. O custo é um driver de terceiros no PC de quem usa o PACTware. | HART-IP como caminho principal (DTM HART-IP em geral pago e uma porta por planta); conector local instalável (software do projeto no PC do usuário). |
| D10 | (alterada em 16/12/2026) Hospedagem numa VM Linux (Ubuntu Server 24.04 LTS) em duas fases. **Desenvolvimento (da Etapa 9A até a 9C, D102):** VM do Azure for Students, na assinatura do autor (US$ 100 de crédito por 12 meses, renovável uma vez por ano enquanto ele for estudante; sem cartão, e a assinatura é desativada, sem cobrança, quando o crédito ou o prazo acabam), no tamanho gratuito por 12 meses B2ats v2 (x64, 2 vCPU com 20% de base e 1 GiB de RAM), na região Chile Central (a assinatura só pode criar recursos em Canada Central, South Africa North, Belgium Central, Brazil South e Chile Central, e em Brazil South nenhum tamanho de VM está liberado para ela; entre as permitidas, Chile Central é a mais próxima com o B2ats v2 liberado, conferido em 16/12/2026 com `az vm list-skus` e `az policy assignment list`); um tamanho maior pago com o crédito só por tempo curto (ex.: um teste de carga). **Permanente (Etapa 9C, antes da abertura pública, Etapa 13):** hospedagem sem prazo para acabar, buscada com o orientador quando o projeto estiver pronto ou quase; candidatas em 16/12/2026: VM do CTIC da UFU, conta da Oracle Cloud em nome da UFU ou Oracle for Research Project Award, créditos de pesquisa da AWS ou do Google, VPS paga com verba de pesquisa, PC do laboratório (Etapa 9B) e o N2P da RNP (em desenvolvimento). Nas duas fases: servidor .NET publicado self-contained (`linux-x64` ou `linux-arm64`, conforme a VM) como serviço systemd (início automático e reinício em falha), atrás do Caddy como proxy reverso com HTTPS automático (Let's Encrypt), também como serviço; PostgreSQL na mesma VM (a partir da Etapa 10), com backup fora dela; portas abertas só as previstas, nas regras de rede do provedor e no firewall da VM; SSH só a partir do IP do autor (no Azure, regra do grupo de segurança de rede), nunca aberto à internet inteira. No Linux, o laço espera com `Thread.Sleep` (D33); a precisão é medida no teste de carga da Etapa 9A. O código continua multiplataforma, com testes no Windows, no Linux x64 e no Linux ARM64. A arquitetura não depende de onde a VM roda, e a implantação é a mesma (`docs/implantacao.md`). | A conta de pessoa física no plano gratuito da Oracle não existe mais no Brasil (resposta do suporte da Oracle, 12/2026; o cadastro só oferece o tipo empresa, com CNPJ), o que derrubou a D10 de 02/12/2026. O Azure for Students o autor já tem (ativado em 16/12/2026, vale até 16/12/2027) e atende a todos os requisitos sem mudar a arquitetura: processo sempre ativo, IP público com a porta 443 e a faixa de portas de planta, IP real dos mestres (D38) e datacenter na América do Sul (Chile Central); o custo é zero durante o desenvolvimento. Riscos aceitos: 1 GiB de RAM e CPU com base de 20% ficam abaixo da RNF07, então o limite real é medido no teste de carga da 9A e, se não bastar, o teste usa por pouco tempo um tamanho maior pago com o crédito; a hospedagem é temporária, por isso a permanente é uma etapa do plano (9C) e a implantação é reproduzível para migrar em poucas horas; os mestres passam pela internet, então a rede de quem usa, inclusive a do laboratório, precisa deixar sair conexões para a faixa de portas de planta. Comparação feita em 02/12/2026 e revista em 16/12/2026 (Microsoft, "Azure for Students" e "Azure free services"; Oracle, "Always Free Resources" e resposta do suporte; AWS, "Cloud Credit for Research"; Google, "Google Cloud research credits"; RNP, "N2P: Nuvem para Pesquisadores", WRNP 2026). | Oracle Cloud Always Free com conta de pessoa física (D10 de 02/12/2026: indisponível no Brasil; com o CNPJ da UFU, fica entre as candidatas à hospedagem permanente); PC do laboratório como hospedagem principal (D10 de 21/11/2026: dependia da chegada do PC e da TI para IP público, DNS, certificado e portas; continua como alternativa opcional, e as alternativas descartadas para ele naquela data, como tudo no Windows, dual boot e WSL2, continuam descartadas); tamanho B2s do Azure (2 vCPU e 4 GiB) o tempo todo (o crédito duraria só uns 3 meses); Google Cloud e2-micro (só regiões nos EUA e 1 GB por mês de saída); AWS no plano gratuito (só por 6 meses); DigitalOcean pelo GitHub Student Pack (benefício encerrado); Firebase, Vercel, Netlify, Render, Koyeb, Heroku e hospedagem serverless (só HTTP, sem processo sempre ativo nem portas TCP próprias); Railway e Fly.io (proxy TCP com porta sorteada e sem o IP real do mestre; o Fly.io não tem mais plano gratuito); túneis como Cloudflare Tunnel, ngrok e playit.gg (TCP fora do HTTP exige programa no PC do usuário, contra a RNF01); CloudLab e Chameleon (ambientes de teste dos EUA, com reserva por tempo limitado); Docker por ora (as 1000 portas Modbus exigiriam rede em modo host; pode voltar se a migração pedir). |
| D11 | Soft-PLC (Fase 4) roda em .NET no mesmo laço da planta, lendo a imagem de I/O direto; projetos em PLCopen XML. | Determinismo total na malha fechada; intercâmbio com CODESYS, OpenPLC e Beremiz. | CLP rodando no navegador. |
| D12 | Modelos 3D: Blender → glTF binário (.glb) com compressão (Draco ou Meshopt, texturas KTX2); ligação objeto ↔ variável por convenção de nomes. | Carregamento rápido no navegador; serve a qualquer motor. | FBX e formatos proprietários. |
| D13 | Contas com ASP.NET Core Identity e PostgreSQL (EF Core): e-mail com verificação e login social (Google, Microsoft, GitHub); modo visitante sem conta, com limites. | Componente maduro, gratuito e no mesmo processo; visitante mantém o “só abrir o site”. | Provedor de identidade separado (ex.: Keycloak), pesado para o PC do laboratório. |
| D14 | (tempos alterados em 28/12/2026, pela D78) Planta salva (dono, cenário, configurações, estado) separada da instância em execução; instância hiberna sem ninguém conectado e retoma do mesmo estado. | Muitos usuários cadastrados com poucas plantas rodando ao mesmo tempo; o servidor modesto aguenta. | Plantas sempre rodando. |
| D15 | (alterada em 25/11/2026, pela D46) Colaboração sem papéis: quem tem acesso a uma planta tem os mesmos direitos (D46); vale a última escrita; toda ação registrada com autor e horário. | Simples, previsível e auditável, como numa sala de controle com vários operadores. | Bloqueio de edição por usuário; papéis dono, operador e observador (até 25/11/2026). |
| D16 | Idiomas: textos em arquivos de recurso (i18next no frontend, recursos .NET no backend); idioma do navegador; pt-BR, en e es; traduções iniciais geradas com IA e revisadas; termos técnicos (coil, holding register, HART) mantidos. | Tradução de qualidade e sem custo em tempo de uso; adicionar idioma = adicionar um arquivo. | Tradução automática em tempo real (custo, latência, erros em termos técnicos). |
| D17 | Plataforma aberta ao público, com limites por conta e por IP, fila quando o servidor lotar, termos de uso e política de privacidade (LGPD). | Cumpre o objetivo de abrir o software a qualquer pessoa sem derrubar o servidor do laboratório. | Acesso restrito à universidade. |
| D18 | Código escrito do zero; do protótipo, só os modelos 3D são aproveitados. | A arquitetura é outra (servidor autoritativo, web); código novo nasce testado e coerente com as decisões deste documento. | Portar código do protótipo Unity. |
| D19 | (alterada em 25/11/2026, pela D51) Design numa trilha própria (D1: prototipagem; D2: sistema de design), entre a Etapa 7 e a Etapa 10. Até lá, telas funcionais simples, já usando tokens (variáveis CSS). IHM segue a ISA-101. | Decisões de interface tomadas num protótipo navegável aprovado pelo orientador; o redesenho vira troca de tokens e componentes, sem refazer telas; as telas da Fase 2 já nascem no design final. | Desenhar cada tela na etapa que a cria; design só no fim do projeto. |
| D20 | (11/11/2026, Etapa 0) Testes .NET com xUnit v3 (4.x) sobre a Microsoft Testing Platform, ativada no `global.json` (`"test": {"runner": "Microsoft.Testing.Platform"}`), que também fixa o SDK 10 (`rollForward: latestFeature`). | É o caminho padrão do xUnit 4 com o SDK 10; dispensa `Microsoft.NET.Test.Sdk` e `xunit.runner.visualstudio`; local e CI usam o mesmo SDK, então os avisos tratados como erro são os mesmos nos dois. | VSTest (o xUnit 4 o trata como legado no SDK 10); deixar o SDK livre (o SDK 11 local daria avisos diferentes dos do CI). |
| D21 | (11/11/2026, Etapa 0) TypeScript fixado em 6.0.x até o typescript-eslint aceitar o TypeScript 7; stylelint com `stylelint-declaration-strict-value` obriga tokens (`var(--…)`) em cor, fonte, espaçamento e raio. | O typescript-eslint 8.72 exige TypeScript abaixo de 6.1; a regra de tokens passa a ser verificada no lint, e não só combinada. | TypeScript 7 sem lint com tipos; tokens só por convenção. |
| D22 | (14/11/2026, Etapa 1) Gerador pseudoaleatório próprio para o ruído: xoshiro256\*\* com a semente expandida por SplitMix64 (`Instrumenta.Core.Numerics.SeededRandom`), com teste contra vetores de referência. | A sequência do `System.Random` com semente não é garantida entre versões do .NET, e a sequência do ruído faz parte do determinismo (RNF02). | `System.Random` com semente. |
| D23 | (15/11/2026, Etapa 3) O `scenario.json` é validado por código próprio (`ScenarioLoader` e `ScenarioPlant`), que acumula os erros com o caminho do campo. O esquema JSON (`scenarios/scenario.schema.json`) é gerado do mesmo registro de tipos de componente e conferido por teste. | Mensagens em português com o caminho do campo e sem dependência nova; o esquema serve ao editor e não diverge do validador. | Biblioteca de JSON Schema como validador (mensagens genéricas e mais uma dependência). |
| D24 | (15/11/2026, Etapa 3) A ordem em que os componentes avançam no passo é calculada pelas ligações: quem fornece um sinal avança antes de quem o consome. Num laço de realimentação, a ligação que fecha o laço entrega o valor do passo anterior e entra num componente com estado; um laço só de componentes sem estado (laço algébrico) é erro de validação. | A ordem dos componentes no arquivo deixa de importar, e o resultado continua determinístico (RNF02). | Executar na ordem do arquivo; resolver laços algébricos por iteração. |
| D25 | (15/11/2026, Etapa 3) Cada transmissor tem gerador de ruído próprio, com semente `noiseSeed + k` (k = ordem do transmissor no arquivo, a partir de 0), e sorteia uma vez por passo. O ruído não entra no hash de estado. | Acrescentar um instrumento no fim não muda o ruído dos anteriores; o primeiro transmissor reproduz o gerador único do modelo da Etapa 1. | Um gerador único para a planta inteira. |
| D26 | (15/11/2026, Etapa 3) Unidades de vazão nos componentes: `tank` em m³/s; `drum`, `burner` e `steamPressure` em kg/s; `pump` e `valve` na unidade de vazão do cenário. | O bloco de diagnóstico da caldeira é em kg/s; o tanque da Etapa 1 fica como estava. | Converter tudo para uma única unidade de vazão. |
| D27 | (15/11/2026, Etapa 4) No formato `float32`, o sinal analógico de endereço `a` ocupa os registradores `2a` e `2a+1`. Heartbeat e bloco de diagnóstico não mudam de endereço, e o cenário é recusado se eles caírem sobre os sinais nesse arranjo. | Um `float32` precisa de 2 registradores e os endereços dos sinais no mapa são consecutivos; a regra é simples de explicar e de configurar no mestre. | Mapa separado para o `float32`; manter os endereços e sobrepor sinais. |
| D28 | (15/11/2026, Etapa 4) A medição satura em 3,8 e 20,5 mA; 3,6 e 21 mA só aparecem com o transmissor em falha (NAMUR NE43). No formato 0–27648 as contagens vão de −4864 a 32511; nos formatos 0–10000 e 0–32767, o valor é limitado ao que cabe em `INT` (em 0–32767, 21 mA satura em 32767). | Comportamento de transmissor real; o mestre distingue medição fora da faixa de instrumento em falha. | Corrente sem limite; registrador sem sinal nos outros formatos. |
| D29 | (15/11/2026, Etapa 4) A faixa (LRV/URV) fica na entrada `io` de cada registrador, na unidade do sinal da planta; `unit` e `unitFactor` dão a unidade de engenharia (valor de engenharia = valor do sinal × fator), usada no `float32`, no bloco de diagnóstico e nos valores forçados. | A planta continua em SI (D06) e o usuário vê bar e %. | Faixa em unidade de engenharia; planta fora do SI. |
| D30 | (15/11/2026, Etapa 4) O valor forçado é guardado em unidade de engenharia (ou booleano), passa pela faixa e pelo formato atuais e tem prioridade sobre a planta e sobre a falha do transmissor. | Continua válido quando o formato muda. | Forçar o valor bruto do registrador. |
| D31 | (15/11/2026, Etapa 4) Ao trocar o formato analógico ou a ordem das palavras, os comandos que estão nos holding registers são regravados no novo formato. | Sem isso, as contagens antigas seriam lidas no formato novo e as válvulas dariam um salto até o mestre reescrever. | Deixar os registradores como estão; zerar os comandos. |
| D32 | (15/11/2026, Etapa 4) O watchdog conta tempo simulado (passos da planta), e não tempo de relógio. | Determinismo (RNF02): uma gravação reproduzida dispara o watchdog no mesmo passo. | Temporizador de relógio. |
| D33 | (17/11/2026, Etapa 5) Laço de tempo real em threads dedicadas (padrão: 2), compartilhadas pelas plantas; cada planta fica numa thread só, a menos ocupada quando entra. Os ciclos seguem uma grade fixa no relógio monotônico (`Stopwatch`); depois de um atraso, até 10 passos são recuperados em seguida, e o excesso é descartado e aparece na deriva. No Windows, a espera usa o temporizador de alta resolução (`CREATE_WAITABLE_TIMER_HIGH_RESOLUTION`); nos outros sistemas, `Thread.Sleep`. | Passo de 10 ms preciso no Windows (D10) sem girar a CPU nem mudar o relógio do sistema; a grade fixa não acumula erro (RNF05); uma planta que falha sai do laço sem parar as outras. Medido: 30 plantas, p99 de 0,76 ms e 1,1% de um núcleo. | Uma thread por planta (mais threads e trocas de contexto); `Thread.Sleep` ou `PeriodicTimer` no Windows (resolução de cerca de 15,6 ms); `timeBeginPeriod` (muda o relógio do sistema inteiro); recuperar todo o atraso (rajada de passos depois de uma pausa longa). |
| D34 | (17/11/2026, Etapa 5; formato renomeado na Etapa N, pela D62) Gravação de ensaio em CSV (`industrialsim-recording/1`, depois `instrumenta-recording/1` e, desde a D63, `instrumenta-recording/2`): cabeçalho com cenário, semente, passo e amostragem; por linha, os coils e holding registers brutos copiados no início do passo, as configurações de I/O, as entradas e as saídas da planta em SI e o watchdog; uma linha por passo com mudança e uma a cada 100 ms. A reprodução aplica esses valores passo a passo e gera o mesmo arquivo, byte a byte. A planta em execução escreve o arquivo por uma fila, fora da thread do laço. | Registra os comandos como o mestre os mandou (formato, watchdog e distúrbios incluídos) e transforma a reprodução num teste de determinismo (RNF02); a escrita no disco não atrasa o passo. | Gravar só as entradas da planta em SI (não reproduz formato nem watchdog); uma linha por passo (arquivo 10 vezes maior); escrever no disco pela thread do laço. |
| D35 | (17/11/2026, Etapa 5; a planta salva segue a D78) Uma planta sem cliente expira depois de `IdleTimeout` (padrão: 30 min) sem atividade (criação, consulta pela API ou saída de um cliente); até a Etapa 10, expirar é encerrar. Os erros da API REST trazem só um código (`{ "code": "..." }`), que a interface traduz pelos arquivos de idioma. | Libera memória sem depender do banco de dados (Etapa 10); erros sem texto fixo no servidor (RNF11). | Plantas sem expiração até a Etapa 10; mensagens de erro em texto na API. |
| D36 | (17/11/2026, Etapa 6) Servidor Modbus TCP escrito no projeto (`Instrumenta.Modbus`): cabeçalho MBAP e as funções 1, 2, 3, 4, 5, 6, 15 e 16, lendo e escrevendo direto na imagem de I/O. A FluentModbus (MIT) entra só nos testes, como mestre independente. | Nenhuma das bibliotecas avaliadas (NModbus 3.0, FluentModbus 5.3) expõe o IP de quem escreveu nem deixa segurar a conexão durante o pareamento; a FluentModbus reserva 65.536 endereços por área (o problema do protótipo) e a NModbus aceita todo cliente sem filtro. O protocolo de servidor é pequeno e fica testado contra três mestres independentes. | NModbus ou FluentModbus com uma cópia da imagem sincronizada e um proxy na frente para o pareamento. |
| D37 | (17/11/2026, Etapa 6) Unit ID configurável de 1 a 255 (padrão 1), alterável com a planta rodando. Requisição com outro Unit ID recebe a exceção 0x0B (*gateway target device failed to respond*), sem ler nem escrever. | O erro fica visível no mestre e no log, em vez de um time-out; o `MB_CLIENT` usa 255 por padrão, e o guia mostra as duas saídas. | Ignorar a requisição (time-out sem explicação); aceitar qualquer Unit ID. |
| D38 | (17/11/2026, Etapa 6; limites de conexão alterados pela D86) Pareamento por IP: a conexão de IP não autorizado fica aberta e sem resposta, e as requisições recebidas são descartadas (salvo as que chegam até 50 ms antes de a autorização alcançar a conexão). Um pedido por IP, com prazo de 60 s: aceitar autoriza o IP; recusar fecha e bloqueia o IP por 60 s, sem novo pedido; sem resposta, fecha, e a próxima conexão abre outro pedido; retirar a autorização fecha as conexões do IP. Por planta, até 8 pedidos pendentes e 8 conexões. Mestres autorizados contam como clientes (a planta não expira). As portas da faixa são entregues em rodízio. Até as contas (Etapa 10), quem tem o identificador da planta aceita e recusa. | Comandos antigos não são executados depois da autorização; um mestre que reconecta sozinho (ex.: CODESYS com reconexão automática) não enche a IHM de pedidos; a porta de uma planta encerrada não vai logo para outra. | Responder com exceção enquanto pendente; executar depois do aceite os comandos guardados; reaproveitar logo a porta liberada. |
| D39 | (19/11/2026, Etapa 7) Seção opcional `hmi` no `scenario.json`: `disturbances` (entradas externas que a IHM muda, com faixa e unidade de engenharia) e `alarms` (saídas externas que, ativas, viram alarme). O watchdog disparado é sempre alarme. Um distúrbio não pode estar numa entrada comandada pelo mapa Modbus; o valor pedido é limitado à faixa e vale no passo seguinte. | Cenário novo sem código novo (D04); o servidor decide o que a IHM pode comandar e quando há alarme, e todos os clientes veem o mesmo. | Listas fixas no código do web; deduzir alarmes das entradas discretas (P-101 em operação não é alarme). |
| D40 | (19/11/2026, Etapa 7) Tipos TypeScript gerados por código próprio (`TypeScriptWriter`, por reflexão sobre `Instrumenta.Contracts`; `npm run contracts`) e conferidos por teste, como o esquema do cenário (D23). WebSocket em `/api/plants/{id}/ws`, na porta do site, com mensagens JSON identificadas pelo campo `type` e versão do protocolo no `hello`. O estado vai a 20 Hz (a cada 5 passos, publicado pelo laço numa fila de 1 posição por cliente) como listas de números `float32`, na ordem combinada no `welcome`; Modbus e alarmes só quando mudam. A IHM reconecta sozinha (0,25 s dobrando até 2 s). | Sem dependência nova; contrato C# como fonte única (D05); cerca de 33 kbit/s por cliente (medido); um cliente lento pula estados sem atrasar o laço. | NSwag ou TypeGen (dependência para poucos tipos); nomes dos sinais em cada estado (cerca de 3 vezes mais banda); temporizador por conexão (resolução de cerca de 15,6 ms no Windows). |
| D41 | (19/11/2026, Etapa 7) Reiniciar a planta é remontá-la do cenário, com a mesma semente, mantendo a imagem de I/O, o Modbus, o pareamento e as configurações: os comandos do mestre valem já no primeiro passo, e os distúrbios voltam ao valor inicial. A gravação fecha o arquivo e começa outro (`{id}-{reinício}.csv`). O estado leva o número do reinício (`run`), e a IHM recomeça a tendência. | O mestre não precisa reconectar; o reinício é determinístico (mesmo hash de uma planta nova); cada gravação continua reproduzível do passo 0 (D34). | Criar outra planta (mudaria a porta e o pareamento); continuar o mesmo arquivo de gravação (a reprodução teria um salto). |
| D42 | (20/11/2026, Etapa 8) Mestres permitidos por planta: “vários ao mesmo tempo” (padrão) ou “um por vez”. No modo um por vez, aceitar ou autorizar outro IP retira a autorização do anterior e fecha as conexões dele (o diálogo de pareamento avisa antes); pedir esse modo com mais de um IP autorizado é recusado, e quem configura escolhe quem retirar. | Evita dois mestres escrevendo na mesma planta sem mudar o fluxo de pareamento da D38; o padrão mantém o comportamento das Etapas 6 e 7. | Manter as autorizações e recusar a conexão de um segundo IP enquanto o primeiro estiver conectado (um mestre que reconecta sozinho ficaria preso sem explicação). |
| D43 | (20/11/2026, Etapa 8) Pausar deixa a planta no laço com a situação `Paused`: o passo não avança (tempo simulado, ruído e watchdog param), o estado continua publicado a 20 Hz e o mestre continua lendo e escrevendo; os comandos valem no primeiro passo depois de retomar. Forçar ou liberar com a planta pausada publica as medições na hora; reiniciar uma planta pausada a mantém pausada. | Retomar continua do mesmo estado, bit a bit (mesmo hash de uma planta que nunca pausou); IHM e monitor continuam vivos durante a pausa. | Tirar a planta do laço (perderia a thread e a publicação do estado). |
| D44 | (20/11/2026, Etapa 8) Monitor de registradores e log de comunicação pelo WebSocket da planta (protocolo versão 2). O monitor vai só para as conexões que o ligaram, a 10 Hz, com as linhas do mapa (reenviadas quando o formato muda), valores brutos e de engenharia calculados no servidor, marcas de forçado e a última escrita de cada linha (reenviada quando muda o autor ou a cada 1 s). O log guarda os últimos 500 eventos por planta, em memória, com tipo e argumentos estáveis traduzidos pela IHM; exceções e recusas repetidas viram uma linha com contagem; os novos vão a cada 250 ms. Até as contas, o autor das ações é o IP do navegador. | Escrita no monitor em cerca de 90 ms; 61 kbit/s com o monitor ligado e um mestre escrevendo (medido); a IHM não converte contagens (D01); textos só nos arquivos de idioma (RNF11). | Monitor a 20 Hz (cerca de 100 kbit/s só ele); API REST consultada pela IHM; texto pronto no log do servidor. |
| D45 | (20/11/2026, Etapa 8) Mapa de I/O exportado pelo servidor, no formato e com as faixas atuais da planta: em CSV (`GET /api/plants/{id}/io-map.csv`, colunas em inglês e números na cultura invariante) e em JSON para a página `/plants/{id}/io-map`, que o navegador imprime ou salva em PDF. | Sem dependência nova; o PDF já sai traduzido pelos arquivos de idioma do web. | jsPDF (mais uma dependência no cliente); gerar o PDF no servidor (exigiria os textos traduzidos também no .NET). |
| D46 | (25/11/2026, Etapa D1) Compartilhamento sem papéis. Quem tem acesso a uma planta pode tudo o que quem a compartilhou pode: operar, parear e retirar mestres, configurar, forçar e compartilhar; só quem criou a planta a exclui e remove pessoas. Convite pelo e-mail de quem já tem conta ou por código de 1 uso ou de vários usos, com validade (24 h, 7 dias ou até revogar) e revogável; o código entra em Minhas plantas ou em Turmas, no mesmo campo do código de turma, ou abre como link. Ver sem comandar só existe para o professor, que abre a planta de um aluno pelo painel da turma. | Numa aula, todos da dupla precisam comandar; escolher papel a cada convite é um passo que quase sempre dá "operador"; o código serve para quem está ao lado, sem trocar e-mail. Pedido do autor, aprovado pelo orientador. | Papéis dono, operador e observador (D15 e RF09 até 25/11/2026). |
| D47 | (25/11/2026, Etapa D1) Histórico dos gráficos só da sessão atual, guardado pelo servidor em memória, por planta. A sessão vai de quando a planta começa a rodar (criada ou retomada da hibernação) até ela encerrar ou hibernar; reiniciar zera o histórico (D41). Quem entra depois recebe o histórico da sessão ao conectar. Os últimos minutos ficam a 20 Hz e o resto é reduzido (por exemplo, a 1 Hz: 16 sinais `float32` dão 230 kB por hora por planta). Os ensaios gravados (CSV) continuam como estão. | A aba Gráficos mostra a sessão inteira a quem chega atrasado (o professor, a dupla), sem guardar dados entre sessões, e cabe na memória do PC do laboratório (RNF07). | Histórico só no navegador (quem entra depois veria só dali em diante); histórico persistente entre sessões. |
| D48 | (25/11/2026, Etapa D1) Identidade visual: nome "IndustrialSim Web" (trocado por Instrumenta pela D60, 16/12/2026); logotipo conceito B (balão de instrumento ISA-5.1 com uma resposta ao degrau; trocado pela malha em volta do tubulão pela D61, 21/12/2026); fontes IBM Plex Sans e IBM Plex Mono (SIL OFL 1.1), servidas pelo próprio site, com números sempre em mono; ícones de interface Lucide (ISC) e símbolos de processo próprios no estilo da ISA-5.1. `docs/design/tokens.json` é a fonte dos tokens da D2 (cada chave de `color` vira `--color-<chave>`, nos temas claro e escuro), e o contraste WCAG 2.2 AA de cada par usado é conferido por `tools/design/contraste.mjs`. | Licenças livres e compatíveis; sem pedido a terceiros durante o uso (LGPD, rede do laboratório); paleta com o normal em cinza e cor só para o anormal (ISA-101); uma fonte única para o design e o código. | Conceitos de logotipo A (tubulação) e C (malha); fontes do Google Fonts carregadas em uso. |
| D49 | (25/11/2026, Etapa D1) Navegação dentro da planta por abas, sem a barra global: ⌂ (sai da planta), nome da planta com o menu da planta, Processo fixa e as outras ferramentas em abas que fecham; o + abre o menu de nova aba com um clique. A barra de estado (mestre, situação, tempo simulado, alarmes, Pausar, Reiniciar, Exportar, Compartilhar) fica sempre visível. A aba Comunicação da Etapa 8 se divide em Conexão e Configurações, e entra a aba Gráficos. | Mais espaço para a planta; uma ferramenta a um clique de qualquer aba. Um clique, e não duplo clique: o duplo clique é difícil de descobrir, não existe em tela de toque e exige alternativa de teclado (WCAG 2.1.1). | Barra global dentro da planta; menus separados por ferramenta. |
| D50 | (25/11/2026, Etapa D1) Prioridade de alarme vinda do cenário: cada alarme em `hmi.alarms` do `scenario.json` ganha `priority` (1, 2 ou 3), e a IHM mostra a prioridade por cor, forma e número (círculo com 1, triângulo com 2, quadrado com 3) na faixa de alarmes, no sinóptico e no painel do professor. Na caldeira: watchdog = 1; LSHH-101, LSLL-101 e PSH-101 = 2. | ISA-101: prioridade sempre visível e nunca só pela cor; a prioridade é do processo, e cada cenário define a sua. | Prioridade fixa no código da IHM. |
| D51 | (25/11/2026, Etapa D1) O teste de usabilidade com usuários sai do plano: a Etapa D1 termina com o protótipo navegável aprovado pelo orientador, conferido contra o mapa de telas por script e revisado contra a ISA-101. O roteiro, o termo de consentimento e o formulário do moderador ficam em `docs/design/teste/`, prontos para o caso de o teste voltar. | Decisão do autor, com o protótipo aprovado pelo orientador em 25/11/2026. | Teste com 5 pessoas antes de fechar a D1; adiar o teste para a D2; uma etapa de teste própria. |
| D52 | (02/12/2026, Etapa D2) Catálogo de componentes numa página própria do Vite (`catalog.html`, `npm run catalog`; build à parte com `npm run build:catalog`), fora do site. Cada seção mostra o componente nos temas claro e escuro lado a lado; um teste confere que todo componente exportado aparece no catálogo. | Nenhuma dependência nova; os mesmos componentes, tokens e textos do site; serve também às capturas comparadas. | Storybook (cerca de 100 pacotes a mais e outra configuração de build para manter). |
| D53 | (02/12/2026, Etapa D2) Acessibilidade e regressão visual com telas de dados fixos (`web/ui-tests`): as mensagens de uma planta de verdade são gravadas uma vez (`node ui-tests/record-fixtures.mjs`) e repetidas no navegador no lugar do servidor, sem calcular nada (D01). Cada tela passa pelo axe (`@axe-core/playwright`, MPL-2.0, só em desenvolvimento), com as regras WCAG 2.0 a 2.2 A e AA; violação "serious" ou "critical" reprova. As capturas são comparadas só no Linux, no contêiner oficial do Playwright da versão usada (`mcr.microsoft.com/playwright:v1.65.1-noble`), que gera também as de referência: commit com "[atualizar capturas]" ou disparo manual do CI; o artefato "capturas-de-referencia" é conferido e juntado à mão. | As capturas só são estáveis com as mesmas fontes, o mesmo Chromium e os mesmos dados. | Capturas no Windows de quem desenvolve (fonte renderizada diferente da do CI); comparar com a planta rodando (ruído e tempo mudam a tela). |
| D54 | (02/12/2026, Etapa D2) Prioridade de alarme obrigatória em cada alarme de `hmi.alarms` (D50): `priority` de 1 (mais alta) a 3. Na caldeira: LSLL-101, LSHH-101 e PSH-101 com 2; PSV-101 aberta com 3; o watchdog sempre com 1. WebSocket na versão 3 (`priority` em cada alarme ativo). O `schemaVersion` do cenário não mudou; arquivo sem prioridade é recusado com mensagem que diz o que falta. | A IHM mostra a prioridade em todo alarme (D50); sem valor padrão, nenhum cenário fica com prioridade errada sem ninguém perceber. | Prioridade opcional, com padrão 3. |
| D55 | (02/12/2026, Etapa D2) Criar planta já com o formato analógico e o Unit ID escolhidos (T04): `POST /api/plants` aceita `format` e `unitId` opcionais; valor inválido devolve `invalid-settings` e nenhuma planta é criada. `GET /api/scenarios` informa quantos pontos o cenário tem em cada área do Modbus (cartão do T03). | O protótipo da D1 escolhe o formato ao criar a planta; o mestre já conecta com a configuração certa. | Criar com o padrão e mudar depois em Configurações. |
| D56 | (02/12/2026, Etapa D2) Histórico da sessão (D47) com os últimos 2 minutos a 20 Hz e o resto a 1 Hz, até 12 h por planta (cerca de 3,5 MB na caldeira; as amostras mais antigas saem). O servidor grava com ou sem alguém olhando; o reinício zera. WebSocket na versão 4: logo depois do `welcome` vem `history`. A IHM aplica a mesma redução ao que recebe; os gráficos desenham no máximo 800 pontos por linha. | Quem abre a planta depois vê a sessão inteira, com memória limitada por planta. | Histórico sem limite (uma planta com mestre conectado por dias passaria de dezenas de MB). |
| D57 | (02/12/2026, Etapa D2) Valor forçado mostrado como o mestre o lê em toda a IHM (sinóptico, detalhe do instrumento, painel de forçados e monitor), com a marca FORÇADO; o detalhe mostra a medição da planta como dado à parte. A faixa de tendências e os gráficos continuam com a medição da planta. | A revisão das capturas achou o sinóptico e o detalhe mostrando valores diferentes; a IHM mostra o que o programa do mestre recebe. | Mostrar só a medição da planta, com a marca FORÇADO. |
| D58 | (02/12/2026, Etapa D2) Documentação de uso no próprio site (T26), pública e sem login, em `/docs`. Os guias continuam em `docs/guias/*.md`, fonte única, lidos pelo `marked` (MIT) só para virar componentes do sistema de design, sem HTML do texto na página; links para outro guia ficam no site, e para arquivos do repositório vão ao GitHub; a página é baixada só quando aberta. Imagens em `docs/guias/img`: as do Instrumenta saem dos testes de telas (`DOCS_IMAGES=1`); as dos mestres (CODESYS, TIA Portal, OpenPLC) são feitas pelo autor. Dentro da planta, a documentação abre numa aba nova. Organização pelo modelo Diátaxis (https://diataxis.fr/): Começar, Conectar o mestre, Usar a planta e Referência; estilo pelo guia do Google (https://developers.google.com/style). Cada página tem um nome só em todo lugar, e o texto não fala de etapas do projeto (testes conferem). Com as traduções (Etapa 13), cada idioma ganha a sua pasta. | Pedido do autor na revisão de 01/12/2026: guias detalhados, com imagens, dentro do site. | Manter os guias só no GitHub (sai do site, sem imagens no fluxo); escrever os guias como páginas React (o texto deixaria de ser legível no repositório). |
| D59 | (02/12/2026, Etapa D2; ampliada pela D77 na página Sobre) Movimento só nos controles e painéis, com os tokens `motion.*` (`tokens.json` D2-2), de 120 a 260 ms: hover e clique, entrada de menus, diálogos, avisos e do detalhe do instrumento, esmaecer ao trocar de aba. Nunca nos valores de processo, nas barras de faixa, nos alarmes e nas tendências; nada pisca nem repete. Com "reduzir movimento" no sistema, nada se mexe (WCAG 2.3.3). O lint recusa duração ou curva fora dos tokens. | Pedido do autor na revisão de 01/12/2026, dentro da ISA-101, que reserva a atenção para o processo. | Animação também nos valores e alarmes; nenhum movimento. |
| D60 | (16/12/2026; menção à UFU na página Sobre, pela D75, e domínio pela D74) Nome do projeto: **Instrumenta**, um nome só em todo lugar (site, interface nos três idiomas, documentação, repositório, solução e namespaces .NET, pacote web, serviço e pastas da VM), com o complemento fixo "simulador de plantas industriais" (ou equivalente) junto do nome no título do site, no README e na descrição do repositório, para a busca. A troca no código é a Etapa N, antes da Etapa 10. O logotipo é o da D61 (21/12/2026), trocado junto com o nome; o nome ou o logo da UFU aparecem no site e na divulgação (edital DIRPE 7/2026 do PIVIC). | Projeto aberto e acadêmico: o código é público e faz parte do produto, então nome público e interno diferentes confundem quem chega pelo GitHub, contribui ou cita o projeto. Instrumenta é sério, igual em português, espanhol e inglês, sem acento, e lembra o diferencial do projeto (instrumentos HART e 4–20 mA). Trocar antes da Etapa 10 evita migrar banco, cookies e contas. Conferido em 16/12/2026: nenhum programa de computador com o nome no INPI; uma marca "Instrumenta" em vigor só na classe 35 (consultoria em negócios e marketing, sem relação com software ou educação; princípio da especialidade, Lei 9.279/1996, art. 124, XIX); nenhum produto com o nome em automação ou simulação; `instrumenta.com.br` e a organização `instrumenta` do GitHub já ocupados (domínio definitivo a decidir na Etapa 9C, ex.: subdomínio da UFU ou `.app.br`). | "IndustrialSim Web" (D48: descritivo e genérico); nome público diferente do interno (comum em código fechado, confuso em projeto aberto); PlantaZero (mais chamativo e com domínio livre, mas com tom de startup e "planta" lida como vegetal fora da área); os demais 16 nomes de `docs/design/logo/propostas-nome/` (Malha Aberta, Loop101, Degrau, Usina, Flyball, Simmer, Overshoot, PIDgeon, Sandpipe, Hotloop, Boia, Apito, Chaleira, Sintonia, Fabriquinha, Partida). |
| D61 | (21/12/2026) Logotipo do Instrumenta: a **malha de controle em volta de um tubulão** ("Logo 3" do quadro de nomes e logos): um arco quase fechado terminado em seta, como uma malha realimentada, em volta de um tubulão horizontal com o nível de água em destaque. Traço em `--color-text` e nível em `--color-accent`, nos temas claro e escuro, como o conceito B; versões clara, escura, monocromática e favicon, com o nome Instrumenta em IBM Plex Sans ao lado. O desenho de origem está em `docs/design/logo/propostas-nome/instrumenta-ciclo-simbolo.svg`. A troca no site e na documentação entra na Etapa N, junto com o nome. | Junta as duas ideias centrais do projeto: o controle em malha fechada, que é o que o aluno faz com o seu CLP, e a caldeira com tubulão, a primeira planta. Simples, legível em 16 px e sem texto dentro, como pede a D48. Escolhido pelo autor em 21/12/2026. | Conceito B (D48: balão de instrumento com resposta ao degrau, usado até a Etapa N); os demais símbolos do quadro (Logos 1, 2 e 4 a 10) e os de `docs/design/logo/propostas-nome/`. |
| D62 | (21/12/2026, Etapa N) Compatibilidade com o nome antigo: gravações novas usam o formato `instrumenta-recording/1`, e a reprodução aceita também `industrialsim-recording/1`, mantendo o cabeçalho original na cópia (mesmo hash); as chaves do navegador com o prefixo `industrialsim` (tema, notação de endereço, abas) são copiadas uma vez para o prefixo `instrumenta` ao abrir o site, sem sobrescrever as novas, e depois apagadas (`web/src/storageMigration.ts`). Essas duas compatibilidades e os testes delas são exceções permanentes ao `git grep -i industrialsim`. | Gravações e preferências feitas antes da troca continuam valendo, e a reprodução continua sendo o teste de determinismo (RNF02) também para os arquivos antigos. *Alterada pela D63 no mesmo dia: as gravações do formato 1, com qualquer dos dois nomes, passaram a ser reconhecidas e recusadas na reprodução, porque foram feitas com o modelo numérico anterior; a compatibilidade das preferências do navegador continua.* | Recusar as gravações antigas; perder as preferências; regravar os arquivos antigos com o cabeçalho novo (mudaria o hash). |
| D63 | (21/12/2026, aprovada pelo autor) Funções matemáticas do núcleo deterministas entre plataformas: o núcleo não chama funções transcendentais do `System.Math` (nem de `MathF`, `double`, `float`): `Log`, `Exp`, `Pow`, `Sin`, `Cos`, `Tan`, `Atan`, `Atan2`, `Sinh`, `Cosh`, `Tanh`, `Cbrt` e afins, que o .NET repassa à biblioteca C do sistema (UCRT no Windows, glibc no Linux), com o último bit diferente conforme o sistema, a versão e a CPU. Usa `Instrumenta.Core.Numerics.DeterministicMath`, com `Log` e `Exp` portados do fdlibm 5.3 (Sun Microsystems, aviso permissivo preservado no arquivo), só com operações IEEE 754 básicas, erro ≤ 1 ULP. O ruído dos transmissores passa de Box–Muller ao método polar de Marsaglia (só logaritmo e raiz quadrada); a válvula de igual porcentagem calcula `R^(x−1)` como `Exp((x−1)·Log(R))`. Um teste de arquitetura lê o IL do núcleo e proíbe aquelas funções; o CI compara o hash do estado, o SHA-256 de todas as saídas, um hash de 10⁶ resultados de `Log` e `Exp` e uma gravação de referência com valores fixos, iguais em Windows x64, Linux x64 e Linux ARM64. As gravações passam ao formato `instrumenta-recording/2` (mesmo conteúdo); as do formato 1, com qualquer dos dois nomes da D62, são recusadas na reprodução com a explicação. Feito antes da Etapa 10. | O RNF02 passa a valer entre plataformas, como está escrito: na Etapa N, uma gravação feita na VM Linux diferiu em 1 ULP numa medição ao ser reproduzida no Windows (o cosseno da UCRT sai fora do arredondamento correto em 4,1% dos argumentos do ensaio, contra 0,17% na glibc, e ainda muda conforme a CPU tem FMA3), e a gravação anterior só reproduziu por sorte (`docs/validacao/d63.md`). Antes da Etapa 10 não há gravações de usuários a perder. | Restringir o RNF02 à mesma plataforma (a “plataforma” nem é estável: muda com a CPU e com atualizações do sistema); arredondar o ruído a uma grade (reduz, mas não elimina); manter Box–Muller com cosseno próprio (mais código para o mesmo resultado); manter a reprodução das gravações do formato 1 com o modelo antigo (dois caminhos numéricos para dois arquivos de evidência). |
| D64 | (28/12/2026, Etapa 10; encerrada pela D79, na Etapa 11) Uma planta é só do dono. Abrir a mesma planta em duas contas entra na Etapa 11, com o compartilhamento (D46). | Sem compartilhamento, qualquer acesso de outra conta seria falha de segurança. | Endereço da planta como senha de acesso. |
| D65 | (28/12/2026, Etapa 10) Visitante: 1 planta por navegador e 30 por IP, por até 60 minutos (30 sem ninguém). Ela não vira planta salva ao criar a conta. | O limite por IP precisa caber uma turma atrás do mesmo endereço; a planta de visitante não tem dono no banco. | Limite de 1 por IP; converter a planta ao entrar. |
| D66 | (28/12/2026, Etapa 10) Os IPs dos mestres autorizados não são salvos: ao reabrir a planta, o pareamento (D38) é pedido de novo. | O IP é dado pessoal e muda com a rede; autorizar de novo custa um clique. | Guardar os IPs com a planta. |
| D67 | (28/12/2026, Etapa 10) Sem banco configurado ou com ele fora do ar, o servidor funciona só com visitantes e volta a oferecer contas quando o banco responde. | Desenvolver e demonstrar sem PostgreSQL; uma falha do banco não derruba o simulador. | Servidor que não sobe sem banco. |
| D68 | (28/12/2026, Etapa 10) E-mail de conta por SMTP, com MailKit (MIT), pelo plano gratuito do Resend (100 por dia, 3.000 por mês), sem rastreamento de cliques nem de aberturas, com envio por São Paulo. Os dados da conta do Resend ficam nos EUA. Remetente `nao-responda@instrumentalab.com`. | O servidor só conhece SMTP, então trocar de provedor é configuração e DNS. Com o rastreamento desligado, o botão leva mesmo ao site. | Brevo (usado até 28/12/2026: trocava o endereço do botão, e os e-mails caíam no lixo eletrônico do Outlook); Gmail (pouco profissional). |
| D69 | (28/12/2026, Etapa 10) Backup diário do banco na VM e no Azure Blob Storage, guardado por até 7 dias, com uma chave que só cria arquivos. Ensaios (CSV) e chaves de sessão ficam de fora. | Uma VM perdida ou invadida não apaga as cópias; 7 dias limitam por quanto tempo os dados de uma conta excluída ainda existem. | Backup só na VM; chave com permissão de apagar. |
| D70 | (28/12/2026, Etapa 10) Licença do Npgsql (PostgreSQL License) aceita: é permissiva, como a MIT. | É o driver do PostgreSQL para o EF Core (D13). | — |
| D71 | (28/12/2026, Etapa 10) Limites por conta: 20 plantas salvas, 3 em execução e 20 ensaios por planta. O estado das plantas em execução é copiado para o banco a cada minuto. | A VM tem 1 GiB; uma queda perde no máximo cerca de um minuto. | Sem limites; gravar só ao hibernar. |
| D72 | (28/12/2026, Etapa 10) Protocolo do WebSocket na versão 5: a planta salva hibernada é retomada ao conectar, e as boas-vindas trazem o nome, o prazo do visitante e a porta anterior, se mudou. | A página precisa avisar que a porta mudou, para o mestre ser reconfigurado. | — |
| D73 | (28/12/2026, Etapa 10) PostgreSQL 16 na própria VM, só pelo socket local e sem senha (autenticação *peer*). | Nenhuma porta de rede nem senha de banco a guardar; sem custo. | Banco gerenciado do Azure (consome o crédito); acesso por TCP. |
| D74 | (28/12/2026, Etapa 10) Domínio próprio `instrumentalab.com`, comprado pelo autor em 26/12/2026. `www` e o nome gratuito do Azure levam a ele. | Os e-mails de conta precisam de um domínio próprio, e o endereço não muda se a VM mudar. | Nome gratuito do Azure; `instrumenta.com` (ocupado). |
| D75 | (28/12/2026, Etapa 10) Muda a D60: a UFU e a FEELT são citadas na página Sobre (`/about`, T27), e não no rodapé. No rodapé ficam a documentação, a Sobre e o código-fonte; a versão curta fica no fim da Sobre. | Pedido do autor: o site deve parecer um produto, não um aviso de projeto. A Sobre mantém a menção que o edital do PIVIC pede. | Aviso do projeto no rodapé de todas as páginas. |
| D76 | (28/12/2026, Etapa 10) E-mails em texto e HTML, com um botão e o endereço por extenso, sem imagens, com as cores dos tokens. | Pedido do autor; o texto puro continua para quem lê sem HTML. | Só texto. |
| D77 | (28/12/2026, Etapa 10) Amplia a D59: na página Sobre, fora das telas de processo, há entradas suaves ao rolar e um sinal que percorre a malha (tokens `duration-reveal`, 600 ms, e `duration-travel`, 1200 ms). Toca uma volta e para, tem botão de pausar, e nada se mexe com "reduzir movimento". É ilustração, sem calcular a planta (D01). | Pedido do autor: a página mostra o caminho do sinal, da planta ao controlador. | Animação contínua; a mesma animação nas telas de processo. |
| D78 | (28/12/2026, Etapa 10) Muda a D14 e a D35: a planta salva hiberna sozinha, sem botão, em 5 minutos sem página nem mestre (`AbandonedTimeout`) e em 30 minutos com a página aberta, sem mestre e sem comando (`IdleTimeout`). Com mestre conectado, não hiberna. No limite de 3 em execução, abrir outra hiberna a que está parada há mais tempo; só recusa se todas estão em uso. | Ninguém precisa lembrar de hibernar, e a memória volta logo. Não é na hora de fechar porque recarregar a página ou perder a rede também desconecta. | Botão Hibernar agora; hibernar no instante em que a página fecha; 30 minutos para tudo. |
| D79 | (28/12/2026, Etapa 11) Entrar numa planta compartilhada exige conta, por código ou por e-mail; encerra a D64. Até 20 pessoas por planta, contando quem a criou. A planta em execução conta no limite de quem a criou, mesmo aberta por outra pessoa; uma cópia (Duplicar) é de quem copiou. Quem recebeu acesso pode sair quando quiser. | O autor de cada ação precisa de um nome, e o visitante não salva nem compartilha (D13). | Código para visitantes; cada pessoa gastando o próprio limite pela mesma planta. |
| D80 | (28/12/2026, Etapa 11) Convite por e-mail: vale 7 dias e é aceito em Minhas plantas, por quem entrou na conta daquele e-mail; o e-mail só avisa, sem código dentro. A resposta a quem convida é sempre a mesma, e a mensagem só sai se a conta existir. Só quem convidou vê o endereço. Limite de convites por conta e por hora, separado dos e-mails da conta. | Não revela quem tem conta (como no cadastro, Etapa 10); encaminhar o e-mail não dá acesso; convites em excesso não impedem a pessoa de trocar a própria senha. | Acesso imediato sem aceite; link com código dentro do e-mail. |
| D81 | (28/12/2026, Etapa 11) Código de acesso com 8 caracteres (alfabeto de 32 sem letras ambíguas, 40 bits), mostrado como `4K9T-TQ2H`, com até 10 tentativas por minuto por conta. O link leva o código depois do `#`, que não chega aos logs de acesso, e a entrada pede um clique. | Com 6 caracteres (protótipo da D1), sobraria pouca folga contra tentativa e erro com muitos códigos ativos. | 6 caracteres; link longo sem código digitável. |
| D82 | (28/12/2026, Etapa 11) Remover uma pessoa revoga também todos os códigos ativos da planta e os convites que ela fez; o aviso está na confirmação. Quem perde o acesso é desconectado na hora. | Com um código de vários usos ainda válido, a pessoa voltaria em seguida. | Remover só a pessoa; lista de bloqueados. |
| D83 | (28/12/2026, Etapa 11) O log da planta é só da sessão e em memória, como o histórico (D47): some ao hibernar, e o CSV serve para guardar. As ações das pessoas têm espaço próprio (1.000), separado dos eventos do Modbus (500, D44). | Não guarda nomes nem IPs no banco (D66, RNF10); um mestre que reconecta sem parar não apaga as ações. | Log no banco, que mostraria quem mexeu em sessões anteriores. |
| D84 | (28/12/2026, Etapa 11) O aviso de conflito aparece quando duas conexões Modbus abertas escrevem o mesmo coil ou holding register com menos de 1 s entre as escritas, seja qual for o valor. É contado por conexão, e não por IP. O heartbeat fica de fora. O modo "um mestre por vez" (D42) continua por IP. | Percebe dois mestres atrás do mesmo IP (laboratório com NAT). Uma dupla que divide as malhas, cada um com seu mestre e seu heartbeat, não recebe aviso à toa. | Contar por IP; avisar também no heartbeat; limitar os mestres pelo número de pessoas na tela (recarregar a página derrubaria um mestre em uso). |
| D85 | (28/12/2026, Etapa 11) `dotnet-ef` (MIT) como ferramenta local do repositório, com versão fixa em `dotnet-tools.json`, só para gerar migrações. | Mesma versão para todos, sem instalação global. | Ferramenta global sem versão fixa. |
| D86 | (28/12/2026, Etapa 11) Muda a D38: as conexões Modbus à espera do pareamento têm vagas próprias, até 8 por planta e 2 por IP, separadas das 8 dos mestres autorizados. | Com 8 vagas para todos, um único IP não aceito ocupava todas, e o mestre autorizado deixava de ser atendido (comprovado em 28/12/2026). | Só aumentar o limite; bloquear na rede (vários mestres do laboratório saem pelo mesmo IP). |
| D87 | (28/12/2026, Etapa 12) A planta de uma atividade é da atividade, e não de uma conta: abre uma exceção à D46 e à D71. O aluno (ou a equipe) opera, pareia, configura e força, mas não exclui, renomeia nem compartilha, e ela não conta nos limites pessoais dele. Excluir a turma, ou a conta do professor, leva as plantas e os ensaios. | O professor precisa encontrar todas as plantas da turma, e o aluno não pode perder uma planta pessoal para fazer a atividade. | Planta do aluno compartilhada com o professor; planta do professor compartilhada com os alunos (o limite de 3 em execução é dele). |
| D88 | (28/12/2026, Etapa 12) As equipes são da turma e montadas pelo professor na aba Alunos, com um botão que as forma por tamanho e ajuste aluno por aluno. A planta fica com a equipe quando alguém entra ou sai dela. | Uma equipe serve a todas as atividades, e o professor sabe quem está em cada uma. | Alunos escolhendo a própria equipe; equipes por atividade. |
| D89 | (28/12/2026, Etapa 12) Falha de instrumento, em tempo simulado: sensor aberto (3,6 mA), falha de eletrônica (21 mA), deriva (1% da faixa por minuto) e travamento no último valor, até ser retirada ou por um prazo. Muda o que o transmissor mede: o mestre, a IHM, as tendências e o histórico mostram a leitura com falha; as chaves de nível e pressão, os alarmes e o bloco de diagnóstico seguem o processo. O professor escolhe se avisa o aluno: avisado, vira alarme de prioridade 2; senão, só o professor vê a marca e a linha no log. | O aluno diagnostica pelo comportamento da planta, como numa planta real, sem que outra parte da tela entregue a resposta. | Falha só no registrador do mestre (os gráficos mostrariam o valor certo). |
| D90 | (28/12/2026, Etapa 12) Se o professor desliga o bloco de diagnóstico na atividade, o aluno não o religa e só baixa os ensaios depois que a atividade encerra. | O bloco e o CSV levam o valor real da planta, e entregariam a falha numa avaliação. | Só desligar o bloco, com o aluno podendo religar. |
| D91 | (28/12/2026, Etapa 12) O professor observa a planta do aluno sem comandar, e o servidor recusa os comandos dele. Só abre plantas em execução, não as mantém acordadas e aparece na presença como quem observa. | Abrir uma planta hibernada faria o processo andar sem o aluno; quem opera deve saber que está sendo visto. | Observação oculta; professor com os mesmos direitos do aluno. |
| D92 | (28/12/2026, Etapa 12, pedido do autor) Injetar em todas vale para todas as plantas da atividade: nas que rodam, na hora; nas hibernadas e nas que ainda não foram abertas, a falha ou o distúrbio fica guardado e entra quando a planta abrir, com a duração contada dali. A tela diz quantas receberam agora e quantas vão receber. | A falha acontece para todos, também para quem entra depois. | Só as plantas em execução. |
| D93 | (28/12/2026, Etapa 12) As plantas de atividade sempre gravam o ensaio. A turma é exportada num ZIP com um CSV por planta, o do último ensaio, com o nome do aluno ou da equipe; uma opção leva todos os ensaios, numerados. | Um arquivo por planta é o que se corrige; quem reabriu a planta tem mais de um. | Juntar vários ensaios num CSV (a reprodução não aceitaria). |
| D94 | (28/12/2026, Etapa 12) Código da turma no formato da D81, no mesmo campo e no mesmo link do código de planta; vale até o professor trocá-lo. O professor vê o nome de exibição dos alunos, e não o e-mail; o aluno vê só a própria equipe. | Um campo só para quem digita; dados pessoais mínimos (RNF10). | Código de 6 caracteres do protótipo; lista da turma visível a todos. |
| D95 | (28/12/2026, Etapa 12) Limites: 60 alunos por turma, 10 turmas por conta e 20 atividades por turma. O total de plantas em execução no servidor passa de 40 para 100, também na VM, onde 100 foram medidas em 28/12/2026. | Uma turma de 30 quase esgotava o limite. A VM aguentou 200 na Etapa 9A, antes do PostgreSQL. | Manter 40. |
| D96 | (28/12/2026, Etapa 12) Gravação no formato `instrumenta-recording/4`: acrescenta uma coluna por transmissor com a falha em vigor (`LT-101_fault`). Os formatos 2 e 3 continuam sendo reproduzidos. Com a atividade aberta, o aluno baixa o ensaio no formato 3, sem as colunas; depois que ela encerra, baixa o arquivo inteiro. | Sem a coluna, o ensaio não explica por que o mestre agiu daquele jeito, e a reprodução não refaria a falha. No CSV do aluno, a coluna entregaria uma falha injetada sem aviso (D89). | Manter o formato 3. |
| D97 | (28/12/2026, Etapa 12) Campo opcional `hmi.overview` no `scenario.json`: as medições que o painel da turma mostra em cada cartão; sem ele, as duas primeiras do mapa. O painel recebe uma mensagem por segundo com a turma inteira, por um WebSocket próprio. | Cenário novo sem código novo (D04); uma conexão por professor, e não uma por planta. | LT-101 e PT-101 fixos no código; o WebSocket de cada planta. |
| D98 | (28/12/2026, Etapa 12B) Ensaio terminado vira `.csv.gz` numa thread própria, um por vez e em ritmo limitado (padrão: 25% de um núcleo, `RecordingCompaction:MaxCpuFraction`). O CSV só é apagado depois que o compactado foi gravado no disco, descompactado e conferido por SHA-256, e entrou com o nome definitivo. Uma queda no meio deixa o CSV, e a compactação recomeça ao subir. O que está sendo gravado continua em CSV. | Uma turma grava cerca de 1 GB por aula, e a VM tem CPU de base limitada. O limite é por pausas porque, no Linux, o .NET ignora a prioridade das threads. | Compactar durante a gravação (uma queda perderia o fim do ensaio, e o arquivo aberto não poderia ser lido); tarefa agendada fora do servidor (não saberia quais arquivos estão em uso). |
| D99 | (28/12/2026, Etapa 12B) A compactação só começa 2 minutos depois de o servidor subir (`RecordingCompaction:StartDelay`). Para voltar a uma versão anterior à 12B, os ensaios são descompactados antes, por `deploy/descompactar-ensaios.sh`. | O `atualizar.sh` volta sozinho à versão anterior se a nova não responder em 60 s, e a anterior não abre os compactados. | Começar logo ao subir; descompactar automaticamente em toda volta. |
| D100 | (28/12/2026, Etapa 12B) Nada muda no banco: o nome do ensaio continua o do CSV, e o tamanho dele é lido do fim do gzip, que o guarda em 32 bits (RFC 1952). Um CSV de 4 GiB ou mais, cerca de 10 dias seguidos de gravação, não é compactado. | Voltar de versão não mexe em tabelas. | Coluna com o tamanho no banco. |
| D101 | (28/12/2026, Etapa 12B) Se um CSV e um compactado com o mesmo nome tiverem conteúdos diferentes, os dois ficam e o servidor registra um aviso; quem baixa recebe o CSV. | Acontece se alguém voltar de versão sem descompactar: a versão antiga reaproveita o nome. Nenhum ensaio é apagado em silêncio. | Apagar o mais antigo. |
| D102 | (28/12/2026, decisão do autor) A hospedagem permanente (Etapa 9C) é uma das últimas etapas do projeto, e a abertura pública (Etapa 13) vem depois dela. Até lá, o site continua na VM do Azure for Students, também durante as Fases 3 e 4. | A obtenção da hospedagem ainda está em andamento, e as Fases 3 e 4 não dependem dela. | Esperar a hospedagem para seguir; abrir ao público na VM de desenvolvimento. |
| D103 | (28/12/2026, Etapa 14; vale para os usuários a partir da 14F) A aba Processo abre em 3D. O sinóptico 2D continua a um clique e por atalho, a escolha fica guardada no navegador, e quem não tem WebGL vê o 2D, com um aviso. | Pedido do autor: a imersão é a ideia central do projeto. O 2D continua sendo a tela mais rápida de ler (ISA-101). | Abrir em 2D, com o 3D como opção (protótipo da D1); retirar o 2D. |
| D104 | (28/12/2026, Etapa 14) Amplia a D59: na cena 3D, água, vapor, fluxo, chama e rotores se movem sem parar, em proporção à variável do processo, e o sinaleiro de alarme gira. Números, barras e tendências continuam sem animação. Com "reduzir movimento", o fluxo vira setas paradas. | Na cena, o movimento é a informação: mostra o que corre, para onde e quanto. | Cena sem movimento contínuo; animação decorativa, sem ligação com o processo. |
| D105 | (28/12/2026, Etapa 14) A cena mostra o processo real: água, manômetro e visor de nível seguem o valor real, e o mostrador do transmissor segue a medição. O servidor manda esses valores numa lista própria do WebSocket, fora do mapa Modbus e da gravação. Vale também na atividade com o bloco de diagnóstico desligado (D90). | Com um sensor em falha (D89), os instrumentos discordam, como numa planta de verdade, e o aluno diagnostica comparando. | Cena seguindo a medição, que mostraria água errada com o sensor em falha; esconder o visor em avaliação. |
| D106 | (28/12/2026, Etapa 14) Válvulas manuais HV-101 (água), HV-102 (vapor), HV-103 (purga do tubulão) e HV-104 (gás): componentes da física, no `scenario.json`, operados pela IHM ou pela cena. O mestre não as comanda nem as lê, e o mapa Modbus não muda. | Uma planta real tem bloqueios manuais, e fechá-los é um bom ensaio. Um programa de mestre já feito continua funcionando. | Válvulas só de enfeite; válvulas no mapa Modbus. |
| D107 | (28/12/2026, Etapa 14) Babylon.js (Apache-2.0), baixado só quando o 3D abre. Os decodificadores de malha e textura saem do próprio site. O `.glb` fica no Git, e os `.blend` de origem, no Git LFS. Colisão pelo próprio Babylon, sem motor de física. | O resto do site continua leve; nenhuma requisição a terceiros (D48); os arquivos do Blender passam do limite de 100 MB do GitHub. | Decodificadores da CDN do Babylon (o padrão dele); motor de física Havok, desnecessário para andar e colidir. |

## Arquitetura e estrutura do repositório

Um único processo .NET no servidor (uma VM Linux, D10) mantém todas as plantas; navegador, CLP e PACTware do usuário apenas se conectam a ele.

```text
PC do usuário                                Servidor (.NET 10, VM Linux, D10)
┌─────────────────────────────┐              ┌──────────────────────────────────────────┐
│ Navegador                   │ HTTPS :443   │ Proxy HTTPS (Caddy)                      │
│  3D e VR (Babylon.js)       │─────────────►│        ▼                                 │
│  IHM, turmas e editor       │              │ ASP.NET Core e WebSocket ──► PostgreSQL  │
│  Chrome, Edge ou Quest      │              │        ▼                                 │
│                             │              │ Planta em execução (uma por planta aberta)│
│ Mestre Modbus               │ Modbus TCP   │  ├ Imagem de I/O    ├ Planta (10 ms)     │
│  CLP, CODESYS, SCADA, script│─────────────►│  ├ Modbus :15xxx    ├ Soft-PLC (Fase 4)  │
│ PACTware ► com0com ► página │ WebSocket    │  └ Núcleo HART      └ Gravação CSV       │
│  (ponte Web Serial)         │─────────────►│                                          │
└─────────────────────────────┘              └──────────────────────────────────────────┘
```

Dentro de cada sessão, planta, Modbus, HART e soft-PLC leem e escrevem a mesma imagem de I/O; o navegador recebe o estado da planta pelo WebSocket.

**Módulos do backend (`server/src`)**

| Projeto | Responsabilidade |
| --- | --- |
| `Instrumenta.Core` | Integrador RK4, biblioteca de componentes (tubulão, válvula, bomba, transmissor), motor de cenário, propriedades da água (IF97). Sem rede e sem relógio. |
| `Instrumenta.IO` | Imagem de I/O dimensionada pelo mapa do cenário, formatos analógicos, valores forçados, watchdog. |
| `Instrumenta.Modbus` | Servidor Modbus TCP de uma planta, ligado à imagem de I/O; registro de quem escreveu cada registrador. |
| `Instrumenta.Hart` | Quadros e comandos HART, modelo de instrumento, transportes (HART-IP, serial). |
| `Instrumenta.Sessions` | Instâncias em execução, laço de tempo real, alocação de portas, pareamento, hibernação, gravação e reprodução. |
| `Instrumenta.Accounts` | Contas (ASP.NET Core Identity), plantas salvas, compartilhamento, turmas, limites de uso; acesso ao PostgreSQL via EF Core. |
| `Instrumenta.Contracts` | Mensagens cliente–servidor; fonte dos tipos TypeScript gerados. |
| `Instrumenta.Server` | Host ASP.NET Core: arquivos estáticos, WebSocket, API REST, autenticação. |
| `Instrumenta.SimRun` | Linha de comando que roda um cenário sem servidor, para testes e validação, e faz o ensaio de carga contra um servidor publicado (`carga-rede`, Etapa 9A). |
| `Instrumenta.Plc` | Runtime do soft-PLC e leitura de PLCopen XML (Fase 4). |

**Módulos do frontend (`web/src`)**

- `net`: cliente WebSocket e tipos gerados do contrato.
- `design`: tokens (variáveis CSS, temas claro e escuro) e componentes do sistema de design.
- `scene`: cena Babylon.js, câmera em primeira pessoa, ligação de objetos 3D a sinais, interpolação, efeitos visuais (água, bolhas, vapor, fluxo) e vista em corte.
- `xr`: sessão WebXR, locomoção e painéis em VR.
- `ui`: React; menu, seleção de cenários, IHM, tendências, alarmes, pareamento, configurações, monitor de registradores, configurador HART.
- `account`: login, minhas plantas, compartilhamento, turmas e painel do professor.
- `editor`: editores Ladder e FBD (Fase 4).
- `locales`: arquivos de idioma (pt-BR, en, es).

**Estrutura do repositório**

```text
instrumenta/
├─ server/
│  ├─ Instrumenta.sln
│  ├─ src/        (projetos da tabela acima)
│  └─ tests/      (um projeto de testes por módulo)
├─ web/
│  ├─ package.json, vite.config.ts
│  └─ src/        (net, scene, xr, ui, account, editor, locales)
├─ scenarios/
│  └─ caldeira/
│     ├─ scenario.json
│     └─ model.glb
├─ tools/         (implementações de referência em Python para validação cruzada)
├─ deploy/        (pacote, instalação e atualização, systemd, Caddyfile, logs e firewall da VM Linux; roteiro em docs/implantacao.md)
└─ docs/
   ├─ descritivo.md, plano.md
   ├─ guias/      (conexão com TIA Portal, CODESYS, OpenPLC, Python, PACTware)
   └─ validacao/  (evidências de cada etapa)
```

**Pacote de cenário:** o `scenario.json` tem `schemaVersion`, identificação, componentes com parâmetros, ligações entre sinais, mapa de I/O com escalas, instrumentos HART (tag, faixa, amortecimento, unidade) e o bloco `visual`. O bloco `visual` liga objetos do glTF, nomeados pela tag e pela parte (ex.: `FV-101_disco`), aos sinais que os animam.

## Planta inicial: caldeira

O primeiro cenário é uma caldeira com tubulão, controlada em nível e pressão pelo CLP do usuário. A lista abaixo é uma proposta inicial, a ajustar com o orientador; as tags seguem o padrão ISA-5.1.

| Tag | Equipamento | Papel | Sinal visto pelo CLP |
| --- | --- | --- | --- |
| P-101 | Bomba de alimentação (motor) | Fornece água ao tubulão | Saída digital (liga) + entrada digital (em operação) |
| FV-101 | Válvula borboleta de água, com posicionador | Elemento final da malha de nível | Saída analógica 4–20 mA |
| FV-102 | Válvula de combustível do queimador | Elemento final da malha de pressão | Saída analógica 4–20 mA |
| FV-103 | Válvula de saída de vapor | Carga e distúrbio, comandada pela IHM ou pelo professor | Não é do CLP (posição lida em diagnóstico) |
| LT-101 | Transmissor de nível do tubulão | Medição da malha de nível; HART | Entrada analógica 4–20 mA |
| PT-101 | Transmissor de pressão do vapor | Medição da malha de pressão; HART | Entrada analógica 4–20 mA |
| FT-101 | Transmissor de vazão de água | Terceiro elemento (opcional); HART | Entrada analógica 4–20 mA |
| FT-102 | Transmissor de vazão de vapor | Terceiro elemento (opcional); HART | Entrada analógica 4–20 mA |
| LSLL-101 / LSHH-101 | Chaves de nível muito baixo e muito alto | Intertravamento, feito pelo aluno no CLP | Entradas digitais |
| PSH-101 | Pressostato de pressão alta | Intertravamento | Entrada digital |
| PSV-101 | Válvula de alívio | Proteção mecânica, faz parte do modelo físico | Entrada digital (aberta) |

**Malhas que o usuário implementa no CLP:** LIC-101 (LT-101 → FV-101) e PIC-101 (PT-101 → FV-102). Como avanço, controle de nível a três elementos (LT-101, FT-101, FT-102). A planta não tem nenhum controle interno.

**Versões do modelo, com a mesma interface de I/O**

- **v1 (Fase 1):** balanço de massa no tubulão (modelo simples) e pressão com dinâmica de 1ª ordem em função do combustível e da saída de vapor. Serve para testar Modbus, IHM e implantação.
- **v2 (Fase 2):** modelo de tubulão de Åström & Bell (2000), com propriedades da água e do vapor pela IAPWS-IF97. Reproduz o swell/shrink (resposta inversa do nível) e o acoplamento entre pressão e nível.

Como o mapa de I/O é o mesmo nas duas versões, um programa de CLP feito na Fase 1 continua funcionando na Fase 2.

## Mapa Modbus inicial (caldeira)

Qualquer mestre Modbus TCP enxerga a planta como enxergaria cartões de I/O: sinais analógicos em contagens, que ele precisa escalar, no formato escolhido para a planta. Cada cenário define o próprio mapa no `scenario.json`; o mapa abaixo é o da caldeira.

**Convenções**

- **Compatibilidade:** Modbus TCP padrão, sem extensão de fabricante. Funciona com CLPs Siemens (`MB_CLIENT`), CODESYS (Modbus TCP Client; "Master" antes da V3.5 SP22), OpenPLC, SCADAs, Node-RED, Python (`pymodbus`) e, na Fase 4, o soft-PLC do site. Nas tabelas, “CLP” = qualquer mestre.
- **Endereços:** base 0 no protocolo. Ferramentas com base 0 (CODESYS, `pymodbus`) usam o endereço direto. Ferramentas com a notação clássica (Siemens `MB_CLIENT` e muitos SCADAs) usam a coluna “Notação clássica”: coil 0 = `1`, entrada discreta 0 = `10001`, input register 0 = `30001`, holding register 0 = `40001`. A IHM mostra as duas.
- **Formato analógico (escolhido por planta):** 0–27648 (padrão, igual ao cartão Siemens), 0–10000, 0–32767 ou `float32` em unidades de engenharia. Nos três primeiros, o início da faixa (4 mA) é 0 e o fim (20 mA) é o máximo. A faixa (LRV/URV) de cada transmissor vem do cenário e pode mudar via HART.
- **Fora da faixa (formato 0–27648):** acima de 20 mA chega a 32511; abaixo de 4 mA vira inteiro negativo em complemento de dois (ler como `INT`). Correntes de falha NAMUR NE43: 3,6 mA → −691; 21 mA → 29376.
- **Unit ID:** 1 por padrão, configurável por planta.
- Um comando escrito vale no início do passo seguinte (≤ 10 ms).
- **Watchdog (por planta, padrão desligado):** se o heartbeat ficar 2 s sem mudar, a planta vai ao estado seguro: FV-101 abre (falha aberta), FV-102 fecha (falha fechada) e P-101 continua como estava.

**Coils (o CLP escreve)**

| Endereço | Notação clássica | Sinal |
| --- | --- | --- |
| 0 | 1 | P-101: 1 = ligar a bomba |

**Entradas discretas (o CLP lê)**

| Endereço | Notação clássica | Sinal (1 = condição presente) |
| --- | --- | --- |
| 0 | 10001 | P-101 em operação |
| 1 | 10002 | LSLL-101: nível muito baixo |
| 2 | 10003 | LSHH-101: nível muito alto |
| 3 | 10004 | PSH-101: pressão alta |
| 4 | 10005 | PSV-101 aberta |
| 5 | 10006 | Watchdog disparado |

**Holding registers (o CLP escreve)**

| Endereço | Notação clássica | Sinal | Escala |
| --- | --- | --- | --- |
| 0 | 40001 | FV-101: comando da válvula de água | Formato analógico da planta |
| 1 | 40002 | FV-102: comando da válvula de combustível | Formato analógico da planta |
| 10 | 40011 | Heartbeat do CLP | Contador livre; basta mudar |

**Input registers (o CLP lê)**

| Endereço | Notação clássica | Sinal | Escala |
| --- | --- | --- | --- |
| 0 | 30001 | LT-101: nível do tubulão | Formato analógico da planta |
| 1 | 30002 | PT-101: pressão do vapor | Formato analógico da planta |
| 2 | 30003 | FT-101: vazão de água | Formato analógico da planta |
| 3 | 30004 | FT-102: vazão de vapor | Formato analógico da planta |
| 4 | 30005 | FV-101: posição real | Formato analógico da planta |
| 5 | 30006 | FV-102: posição real | Formato analógico da planta |
| 100–109 | 30101–30110 | Diagnóstico em unidades de engenharia: nível (m), pressão (bar), vazão de água (kg/s), vazão de vapor (kg/s), abertura de FV-103 (%) | `float32` em 2 registradores cada; ordem das palavras configurável; o professor pode desligar |

## Instrumentos HART

Os transmissores LT-101, PT-101, FT-101 e FT-102 são dispositivos HART simulados, e cada mudança de configuração tem efeito real no sinal que o CLP lê. Os posicionadores das válvulas podem virar HART depois, como extensão.

**Pontos definidos na Etapa 2 (prova de conceito com o PACTware)**

- Revisão do protocolo: **HART 7** (definido na Etapa 2). O DTM genérico "Generic H7" da FieldComm Group, que acompanha o PACTware 6.3, só abre o instrumento quando ele se declara HART 7; em HART 5 a tela fica vazia.
- Serial (definido na Etapa 2): 1200 baud, 8 bits, paridade ímpar, 1 stop bit, sem controle de fluxo e sem eco. O "Serial HART CommDTM" usa 5 preâmbulos, 3 retentativas e espera cerca de 0,44 s por resposta (estimado pelo log; a tela dele não tem campo de time-out). A resposta local chega em 15 a 50 ms com a emulação de baud do com0com desligada (recomendado) e em 200 a 330 ms com ela ligada. O uso de RTS e DTR pelo DTM não foi observado; a ponte manteve os dois ligados.
- Comandos que o Generic H7 pede além dos previstos: 7, 8, 9, 20, 48 e 50 (sem o 50, a tela não abre); ele também sonda 31, 40, 44, 45, 47, 52, 53, 54, 72, 76 e 105 e aceita "não implementado". O assistente "Aplicar valores" usa os comandos 36 e 37.
- Endereçamento: os quatro instrumentos em multidrop na mesma porta, cada um com seu endereço de polling.
- Identificação (fabricante e tipo de dispositivo): valores que façam o PACTware usar o DTM HART genérico, sem imitar marca real. Exceção (14/11/2026, a pedido do autor): na prova de conceito da Etapa 2 (`tools/hart-poc`, fora do produto), o instrumento se identifica como o transmissor de pressão Smar LD301 (fabricante `0x3E`, tipo `0x01`; HCF_SPEC-183), só para teste. A identificação dos instrumentos do produto é definida no resultado do portão.

**Comandos e efeito na simulação**

| Comando | Função | Efeito no simulador |
| --- | --- | --- |
| 0, 11, 21 | Identificação (por endereço, tag ou tag longa) | Usado pelo PACTware na busca de dispositivos |
| 1, 2, 3, 9, 33 | Ler PV, corrente, % da faixa e variáveis | Valores vindos da planta, depois do amortecimento |
| 6, 7, 59 | Endereço de polling, configuração de malha, preâmbulos | Parâmetros de comunicação do instrumento |
| 12, 13, 17, 18, 20, 22 | Mensagem, tag, descritor, data, tag longa | Aparecem na IHM e na plaqueta do instrumento no 3D |
| 14, 15 | Informações do sensor e do dispositivo | Faixa, unidade, amortecimento, função de transferência |
| 34 | Escrever amortecimento | Filtro de 1ª ordem na PV, com a constante escrita |
| 35, 36, 37 | Escrever faixa (LRV/URV) | Muda a corrente e o valor 0–27648 que o CLP lê |
| 44 | Escrever unidade da PV | Muda a unidade reportada no HART; a corrente não muda |
| 40 | Modo de corrente fixa | Força a corrente e o valor no Modbus: teste de malha |
| 45, 46 | Trim de zero e de ganho da corrente | Desvio e ganho aplicados à saída de corrente |
| 38, 48 | Limpar “configuração alterada”, status adicional | Bits de status coerentes com o que mudou |
| 41, 42 | Autoteste e reset | Respostas de status; o reset reinicia o instrumento simulado |

**Falhas simuladas (pela IHM ou pelo professor):** sensor aberto, deriva, travamento do valor e falha de eletrônica. Elas levam à corrente de falha NAMUR NE43 e aos bits de status correspondentes.

**Transportes**

- **Serial pela ponte no navegador (caminho do PACTware, conforme o portão da Etapa 2):** o PACTware usa o DTM de modem HART numa COM virtual do com0com; o par dessa porta é aberto pela página da planta com a Web Serial (Chrome e Edge), em 1200 baud, 8 bits, paridade ímpar e 1 stop bit, e os bytes vão e voltam pelo WebSocket da planta. O isolamento entre plantas vem do próprio WebSocket, sem porta extra nem pareamento.
- **HART-IP (extensão):** TCP e UDP, uma porta por sessão (faixa 16000–16999) com o mesmo pareamento do Modbus, ou a 5094 com pareamento por IP. Só entra se o portão da Etapa 2 pedir ou como extensão escolhida.
- **Configurador HART web:** uma aba no site que lista os instrumentos, lê e escreve os parâmetros e, no modo didático, mostra os quadros trocados em hexadecimal. É o caminho HART garantido, sem instalar nada, qualquer que seja o resultado da Etapa 2.

## Plantas, contas e colaboração

Qualquer pessoa pode usar o simulador: sem conta, como visitante, ou com conta, para salvar e compartilhar plantas e participar de turmas. Cada planta em execução é isolada das demais, dentro de um único processo .NET.

**Formas de uso**

| Quem | O que pode fazer |
| --- | --- |
| Visitante (sem conta) | Uma planta temporária (até 60 min), sem salvar nem compartilhar; limite por IP |
| Usuário com conta | Plantas salvas, compartilhamento, participação em turmas |
| Professor (qualquer usuário que cria uma turma) | Painel da turma, atividades, injeção de falhas e distúrbios |

**Planta salva e instância**

- A planta salva guarda dono, cenário, configurações, estado e histórico de ensaios no banco de dados.
- A instância é a planta rodando no servidor. Ela nasce quando alguém abre a planta, hiberna (gravando o estado) depois de 5 minutos sem página nem mestre, ou de 30 com a página aberta e sem uso, e, ao ser reaberta, continua de onde parou. Com mestre conectado, não hiberna (D78).
- Cada instância recebe uma porta Modbus (padrão 15000–15999) e, se o HART-IP for adotado, uma porta HART-IP (padrão 16000–16999). Ao reabrir, o servidor tenta devolver a mesma porta, para o mestre não precisar ser reconfigurado.

**Compartilhamento** (sem papéis, D46)

| Quem | Pode |
| --- | --- |
| Quem criou a planta | Tudo, inclusive excluir a planta e remover pessoas |
| Quem recebeu acesso | Tudo o mais: operar pela IHM, parear e retirar mestres Modbus e HART, configurar, forçar, provocar distúrbios e compartilhar |
| Professor, pelo painel da turma | Apenas ver a planta do aluno, a IHM e o monitor (observador) |

- Convite pelo e-mail de um usuário cadastrado, ou por código de 1 uso ou de vários usos, com validade (24 h, 7 dias ou até revogar), digitado em Minhas plantas ou em Turmas ou aberto como link; o acesso pode ser revogado.
- Várias pessoas operam ao mesmo tempo: vale a última escrita, e cada ação fica registrada com autor e horário. A IHM mostra quem está na planta.
- Vários mestres Modbus podem ser pareados na mesma planta; o monitor mostra quem escreveu cada registrador e avisa conflitos. Quem tem acesso à planta pode exigir um mestre por vez (D42).

**Turmas e professor**

- Qualquer usuário cria uma turma e vira professor dela; alunos entram por código ou link.
- O professor cria atividades (cenário e configuração inicial, por exemplo com uma falha), e cada aluno ou equipe recebe sua planta.
- Painel do professor: todas as plantas da turma ao vivo, com abertura como observador, injeção de falhas e distúrbios em uma ou em todas, e exportação dos ensaios. Plantas pessoais dos alunos, fora da turma, não aparecem.

**Pareamento de um mestre externo (Modbus ou HART-IP)**

1. O site mostra o IP do servidor e a porta da planta, para configurar no mestre (ou no PACTware).
2. Na primeira conexão de um IP novo, o servidor a segura e pergunta a quem está na planta: “Aceitar conexão de 200.18.4.42?”.
3. Aceita, aquele IP fica autorizado na planta; conexões de IPs não autorizados são recusadas e viram aviso na IHM.
4. Recusada ou sem resposta em 60 s, a conexão é fechada.
5. Quem tem acesso à planta pode retirar a autorização a qualquer momento.

## Configurações e diagnóstico da planta

O usuário vê e ajusta tudo o que um integrador ajustaria ao ligar um controlador a um equipamento, sem mexer no modelo físico.

| Configuração | Quem altera | Observação |
| --- | --- | --- |
| IP do servidor | Ninguém (só leitura) | É o endereço (domínio) do servidor. No futuro aplicativo desktop, o usuário escolherá o IP e a porta locais. |
| Porta Modbus e porta HART-IP | Atribuídas pelo servidor | Mostradas na tela; reaproveitadas ao reabrir a planta. |
| Unit ID | Quem tem acesso à planta | Padrão 1. |
| Formato analógico | Quem tem acesso à planta | 0–27648 (padrão), 0–10000, 0–32767 ou `float32` em unidades de engenharia. |
| Ordem das palavras do `float32` | Quem tem acesso à planta | Normal (big-endian) ou invertida (word swap). |
| Notação de endereços exibida | Cada usuário | Base 0 ou clássica (1, 10001, 30001, 40001). |
| Watchdog | Quem tem acesso à planta | Ligado ou desligado, e tempo limite. |
| Mestres permitidos | Quem tem acesso à planta | Um por vez ou vários ao mesmo tempo. |
| Bloco de diagnóstico em unidades de engenharia | Quem tem acesso à planta, ou o professor | Pode ser desligado em avaliações. |
| Faixa, amortecimento e unidade dos instrumentos | Via HART | Pelo configurador do site ou pelo PACTware. |
| Distúrbios e falhas | Quem tem acesso à planta, e o professor | Pela IHM ou pelo painel do professor. |

**Diagnóstico**

- Monitor de registradores ao vivo: valor bruto, valor de engenharia, unidade, autor da última escrita (IP ou usuário) e horário.
- Log de comunicação: conexões, pareamentos, requisições por segundo e exceções Modbus.
- Forçar valores de entradas, por exemplo para simular falha de sensor, com destaque visível de “forçado”.
- Mapa de I/O exportável (CSV e PDF), pronto para configurar o mestre.
- Pausar, retomar e reiniciar a planta, com aviso de que o mestre externo continua rodando.

## Abertura pública e segurança

O site é aberto a qualquer pessoa, dentro e fora da universidade; os limites existem para proteger o servidor modesto e os dados de quem usa.

- **Contas:** ASP.NET Core Identity; senhas guardadas só como hash; verificação de e-mail; login social (Google, Microsoft, GitHub); proteção contra robôs no cadastro.
- **Limites configuráveis:** plantas em execução por conta e por IP, total de instâncias no servidor (com fila e aviso quando lotar), requisições por IP e bloqueio temporário após abuso.
- **Rede:** da internet, só ficam acessíveis a porta 443 (site e WebSocket) e as faixas de portas de planta. Todo o resto fica fechado no firewall.
- **Protocolos industriais:** Modbus TCP e HART-IP não têm senha nem criptografia; a proteção é o pareamento por IP. Isso aparece nos termos de uso e na própria interface.
- **LGPD:** dados pessoais mínimos (e-mail e nome de exibição); termos de uso e política de privacidade; exportação e exclusão da conta; logs com retenção curta.
- **Capacidade:** o limite de plantas e clientes da VM é medido na Etapa 9A (teste de carga crescente); se a demanda passar dele, a mesma implantação migra para uma VM maior (no PC do laboratório, num servidor da universidade ou noutra nuvem). Cada IHM aberta gasta cerca de 33 kbit/s (D40), uns 11 GB por mês se ficar aberta o tempo todo; a saída de dados que passar da cota do provedor sai do crédito do Azure for Students durante o desenvolvimento e entra na escolha da hospedagem permanente (Etapa 9C).
- **Domínio e redes:** domínio do projeto com certificado do Let's Encrypt, emitido pelo Caddy. A rede de quem usa precisa deixar sair conexões para a faixa de portas de planta; na rede da universidade, isso é combinado com a TI. Se o servidor for para o PC do laboratório (Etapa 9B), a TI também fornece IP público, DNS e a liberação das portas.

## Convenções de desenvolvimento e testes

Nenhuma etapa está concluída sem testes automáticos passando no CI e sem a evidência de validação registrada no repositório.

**Idioma**

- Nomes no código (classes, métodos, variáveis) em inglês, como no protótipo.
- Comentários, documentação e mensagens de commit em português.
- Commits, pull requests, issues e versões saem só no nome do autor do projeto: sem `Co-Authored-By` do Claude, sem “Generated with Claude Code” e sem outra menção à ferramenta como autora. Vale para todo o histórico: o CI recusa o commit ou o pull request que tiver essa linha (`.github/scripts/autoria.sh`), e a proteção da `main` exige esse teste. Antes de cada envio, conferir com `git log origin/main..HEAD -i --grep="co-authored-by"` (pedido do Saulo em 29/12/2026).
- Interface: nenhum texto fixo no código. Todo texto vem dos arquivos de idioma (`web/src/locales`, i18next; recursos .NET para mensagens do servidor). Português é o idioma de referência; inglês e espanhol são gerados com IA e revisados.
- O idioma segue o navegador e pode ser trocado pelo usuário. Números e datas são formatados pelo idioma (vírgula ou ponto decimal); unidades de engenharia não mudam.
- Termos técnicos consagrados (coil, holding register, HART, PV, LRV/URV) não são traduzidos.

**Repositório e fluxo**

- Um repositório novo, em formato monorepo (estrutura na seção de arquitetura). O protótipo Unity fica arquivado como referência.
- Branch `main` protegida; uma branch por etapa (`etapa-03-cenarios`); integração por pull request com o checklist de validação da etapa.
- Merge só com CI verde (GitHub Actions: build, testes .NET, testes web).
- Evidências de cada etapa em `docs/validacao/etapa-NN.md`: comandos executados, saídas, números medidos e capturas de tela.

**Backend (.NET)**

- .NET 10, `Nullable` habilitado, `TreatWarningsAsErrors`, analisadores padrão.
- Testes com xUnit. Categorias: unitário, validação numérica (contra solução analítica ou referência), integração (Modbus em loopback, quadros HART) e desempenho.
- O núcleo de simulação não faz I/O, não lê relógio (`DateTime.Now`) e não usa aleatório sem semente.
- O núcleo não usa funções transcendentais do `System.Math` (log, exp, potência, trigonométricas e hiperbólicas): o resultado muda com a plataforma. Usa `DeterministicMath`, e o que faltar entra lá, portado de uma libm com licença permissiva e testado contra referência (D63).
- Física sempre em `double` e em unidades SI. Quando a unidade não for óbvia, ela vai no nome (`levelM`, `pressurePa`, `flowKgPerS`).

**Frontend (TypeScript)**

- TypeScript em modo `strict`, ESLint e Prettier.
- Testes unitários com Vitest; testes de ponta a ponta com Playwright.
- O cliente nunca calcula a planta: só interpola estados recebidos e faz efeitos visuais.
- Cores, fontes, espaçamentos e raios só por tokens (variáveis CSS), desde a Etapa 0. Até a trilha de design, as telas são funcionais e simples; depois, usam os componentes da Etapa D2.
- IHM no estilo ISA-101: fundo neutro, cor reservada para alarmes e estados anormais.

**Versões e dependências**

- Protocolo WebSocket com número de versão na mensagem inicial; esquema do `scenario.json` também versionado.
- Dependências mínimas e com licença permissiva (MIT, Apache-2.0, BSD). Conferir a licença antes de adicionar qualquer pacote; GPL só com decisão registrada.
- Versões exatas fixadas (`packages.lock.json`, `package-lock.json`).

## Instruções para o Claude em cada chat do projeto

Cada chat trabalha em uma etapa do Plano de Desenvolvimento por vez, respeita as decisões deste descritivo e termina mostrando como cada critério de validação foi verificado.

**Ao começar**

1. Ler este descritivo e o Plano de Desenvolvimento.
2. Identificar a etapa atual pela linha “Estado atual” ou perguntar ao usuário. Não adiantar trabalho de etapas futuras.
3. Sem acesso ao repositório, pedir os arquivos que a etapa precisa em vez de supor o conteúdo deles.

**Durante a etapa**

- Seguir as decisões D01 a D107. Se algo pedir para contrariá-las, apontar o conflito e propor a mudança explicitamente; nunca mudar em silêncio.
- Entregar arquivos completos, com o caminho no repositório. Nada de trechos com “...” ou “resto igual”.
- Se a etapa não couber numa resposta, anunciar no início a divisão em partes (A, B, C…). Cada parte termina compilando e com seus testes passando.
- Entregar os testes junto com o código, nunca depois.
- Não inventar APIs de bibliotecas. Na dúvida, dizer a versão assumida e pedir para conferir na documentação.
- Para equações e parâmetros físicos, citar a fonte.
- Responder em português; código com nomes em inglês.

**Nunca**

- Colocar cálculo da planta no cliente web, texto de interface fora dos arquivos de idioma, ou cores e fontes fora dos tokens de design. Copiar código do protótipo Unity (ele só serve de referência).
- Abrir portas de rede além das definidas em Abertura pública e segurança.
- Adicionar dependência com licença GPL ou comercial sem decisão registrada.
- Marcar uma etapa como concluída com critério de validação não verificado.
- Pôr o Claude como autor ou coautor em commit, pull request ou qualquer texto do GitHub, mesmo que a ferramenta sugira essa linha por padrão.

**Ao terminar**

- Listar cada critério de validação da etapa, como foi verificado e o resultado.
- Gerar o conteúdo de `docs/validacao/etapa-NN.md`.
- Sugerir a nova linha de “Estado atual” e qualquer decisão nova para este descritivo.

## Riscos conhecidos

Os maiores riscos são externos ao código: o PACTware funcionar pela ponte serial, as redes de quem usa liberarem as portas de planta e conseguir uma hospedagem permanente depois do Azure for Students. Por isso os dois primeiros são testados cedo (Etapas 2 e 9A), e a hospedagem permanente tem etapa própria (9C).

| Risco | Impacto | Mitigação | Etapa |
| --- | --- | --- | --- |
| PACTware não funcionar pela ponte serial (driver com0com, Web Serial ou tempo de resposta) | Alto | Portão de decisão na Etapa 2 com três resultados já planejados; HART-IP como alternativa; configurador HART no site garante o uso em qualquer caso | 2, 17, 18 |
| Hospedagem do desenvolvimento acabar (crédito do Azure for Students gasto, prazo de 12 meses vencido ou autor sem vínculo de estudante) antes da hospedagem permanente | Alto | Acompanhar o crédito no portal; renovar a oferta todo ano enquanto houver vínculo; buscar a hospedagem permanente com o orientador com antecedência (Etapa 9C); implantação reproduzível (`docs/implantacao.md`) para migrar em poucas horas; backup do banco fora da VM | 9A, 9C, 10 |
| Nenhuma hospedagem permanente gratuita disponível (a conta de pessoa física da Oracle já deixou de existir no Brasil) | Alto | Várias candidatas em paralelo (VM do CTIC da UFU, Oracle em nome da UFU ou Oracle for Research, créditos de pesquisa da AWS ou do Google, PC do laboratório); VPS paga com verba de pesquisa como última opção | 9C, 13 |
| Abuso ou ataque com o site aberto ao público | Alto | Limites por conta e por IP, pareamento, varredura de segurança, monitoramento e alertas | 13 |
| Escopo grande para uma iniciação científica | Alto | Marcos usáveis ao fim de cada fase; Fases 2 e 3 podem trocar de ordem; Fase 4 só no fim | Todas |
| Demanda maior que a VM | Médio | Hibernação de plantas, fila de espera, migração para VM | 10, 13 |
| Usuário sem mestre Modbus disponível (o PLCSIM comum não faz Modbus TCP) | Médio | Guias para opções gratuitas (CODESYS, OpenPLC, Python); soft-PLC do site na Fase 4 | 6, 21 |
| Dados pessoais e LGPD | Médio | Dados mínimos, termos e política de privacidade, exportação e exclusão de conta | 10, 13 |
| Redes que bloqueiam portas diferentes da 443, inclusive a do laboratório, agora que os mestres passam pela internet | Alto | Perguntar à TI se a rede do laboratório deixa sair conexões para a faixa de portas de planta; testar de redes externas; documentar; portas configuráveis | 9A, 13 |
| Desempenho de VR no Quest, que tem processador de celular | Médio | Orçamento de polígonos, níveis de detalhe e texturas KTX2; medir no aparelho | 14, 19, 20 |
| Modelo da caldeira instável com dt = 10 ms | Médio | Verificação cruzada com integrador de passo variável; subpassos se necessário | 15 |
| Servidor fora do ar (falha da VM ou da nuvem) | Médio | Serviços systemd com reinício em falha; backup diário do banco fora da VM; configuração versionada; roteiro para recriar a VM | 9A |
| Traduções imprecisas | Baixo | Revisão humana; termos técnicos mantidos; verificação de chaves no CI | 13 |

## Glossário

| Termo | Significado neste projeto |
| --- | --- |
| Mestre Modbus | Qualquer controlador ou programa que lê e escreve os registradores da planta: CLP real, PLCSIM Advanced, CODESYS, OpenPLC, SCADA, script ou o soft-PLC do site. |
| CLP | Controlador lógico programável. Neste documento, usado também como sinônimo de mestre Modbus. |
| SCADA / IHM | Software de supervisão (telas, alarmes, histórico) / interface homem-máquina. O site tem uma IHM própria. |
| TIA Portal | Software de engenharia da Siemens usado para programar CLPs S7-1200/1500. |
| PLCSIM / PLCSIM Advanced | Simuladores de CLP da Siemens. Só o Advanced (S7-1500, licença paga) faz Modbus TCP com a rede. |
| CODESYS | Ambiente de programação IEC 61131-3 de vários fabricantes, com softPLC e Modbus TCP Master. |
| OpenPLC | CLP de código aberto, com editor e runtime, que pode ser mestre Modbus. |
| Modbus TCP | Protocolo industrial cliente-servidor. A planta é o servidor; o mestre é o cliente. |
| Coil / entrada discreta / holding register / input register | Áreas do Modbus: saída digital, entrada digital, saída analógica e entrada analógica, do ponto de vista do mestre. |
| Notação clássica | Endereços Modbus com prefixo de área (1, 10001, 30001, 40001), usados pela Siemens e por muitos SCADAs. |
| `MB_CLIENT` | Bloco da Siemens que faz o CLP agir como cliente Modbus TCP. |
| HART | Protocolo digital sobreposto ao sinal de 4–20 mA, usado para configurar e diagnosticar instrumentos. |
| HART-IP | HART transportado por TCP/UDP, na porta padrão 5094. |
| com0com | Driver gratuito para Windows que cria pares de portas COM virtuais ligadas entre si: o que entra numa sai na outra. |
| Web Serial | API do Chrome e do Edge que deixa uma página abrir uma porta serial do PC, com permissão do usuário. |
| PACTware / FDT / DTM | PACTware é um aplicativo FDT gratuito; DTMs são os “drivers” que ele usa, de comunicação (modem, HART-IP) e de dispositivo. |
| PV, LRV, URV | Variável primária do instrumento; início e fim da faixa que corresponde a 4 e 20 mA. |
| Amortecimento | Constante de tempo do filtro que o instrumento aplica à medição. |
| NAMUR NE43 | Recomendação que define correntes de falha (≤ 3,6 mA ou ≥ 21 mA). |
| Tubulão | Vaso da caldeira onde água e vapor se separam; o nível é medido nele. |
| Swell / shrink | Resposta inversa do nível do tubulão: ao aumentar a demanda de vapor, o nível sobe antes de cair. |
| Controle a três elementos | Controle de nível que usa nível, vazão de água e vazão de vapor. |
| IAPWS-IF97 | Formulação industrial padrão das propriedades da água e do vapor. |
| RK4 | Método de Runge-Kutta de 4ª ordem, usado para integrar as equações da planta. |
| glTF / .glb | Formato aberto de modelos 3D para a web. |
| WebXR / WebGPU | APIs do navegador para realidade virtual e para gráficos modernos; ambas exigem HTTPS. |
| Soft-PLC | CLP em software; aqui, um runtime no servidor que executa Ladder e FBD. |
| PLCopen XML | Formato padrão para trocar programas IEC 61131-3 entre ferramentas. |
| Planta salva / instância | A planta guardada no banco (dono, cenário, configurações, estado) / a mesma planta rodando no servidor. |
| Visitante | Quem usa sem conta: uma planta temporária, sem salvar nem compartilhar. |
| Turma | Grupo criado por um professor; ele acompanha as plantas das atividades da turma. |
| Pareamento | Autorização, no navegador, dos IPs que podem conectar às portas Modbus e HART-IP da planta. |
| Portão de decisão | Ponto do plano em que um resultado medido decide qual caminho seguir (ex.: caminho do PACTware na Etapa 2). |
| i18n | Internacionalização: textos da interface separados do código, em arquivos por idioma. |

## Referências

**Bibliografia técnica**

- Åström, K. J.; Bell, R. D. *Drum-boiler dynamics*. Automatica, v. 36, n. 3, p. 363–378, 2000.
- IAPWS. *Revised Release on the IAPWS Industrial Formulation 1997 for the Thermodynamic Properties of Water and Steam* (IAPWS-IF97), inclui as tabelas de verificação.
- Especificações HART e HART-IP, FieldComm Group.
- IEC 61131-3 (linguagens de CLP) e especificação PLCopen XML (TC6).

**Fontes consultadas nas decisões (novembro de 2026)**

- [Protótipo: Saulojo/IC\_Proccess\_Simulation](https://github.com/Saulojo/IC_Proccess_Simulation)
- [Unity 6.5 — suporte a APIs .NET na plataforma Web](https://docs.unity.com/en-us/engine/6000.5/manual/platform-specific/webgl/develop/web-dotnet-api-support)
- [Unity Discussions — HDRP não disponível em WebGPU](https://discussions.unity.com/t/unity-6-hdrp-on-webgpu/1540460)
- [Unity 6.6 — WebGPU sai do experimental](https://app.cinevva.com/news/2026-09-01-unity-6-6-webgpu-production)
- [De-Panther/unity-webxr-export](https://github.com/De-Panther/unity-webxr-export)
- [Babylon.js 8.0: glTF, USDz e WebXR](https://blogs.windows.com/windowsdeveloper/2025/04/03/part-3-babylon-js-8-0-gltf-usdz-and-webxr-advancements/)
- [Godot — status da exportação C# para web](https://forum.godotengine.org/t/is-there-an-update-on-exporting-c-projects-to-web/128821)
- [Chrome — limitação de timers em abas ocultas](https://developer.chrome.com/blog/timer-throttling-in-chrome-88/)
- [Meta Horizon — PWAs na Quest Store](https://developers.meta.com/horizon/documentation/web/pwa-overview/)
- [Babylon.js Forum — status do React Native](https://forum.babylonjs.com/t/react-native-babylonjs-what-is-the-current-status/58315)
- [PLCSIM: comunicação S7 vs. comunicação aberta](https://industrialmonitordirect.com/blogs/knowledgebase/plcsim-communication-blocks-s7-connection-vs-open-communication-support)
- [Factory I/O — driver S7-PLCSIM](https://docs.factoryio.com/manual/drivers/s7-plcsim/)
- [FieldComm Group no GitHub (kit HART-IP, cliente C#)](https://github.com/FieldCommGroup)
- [Pepperl+Fuchs — DTM HART Comm](https://files.pepperl-fuchs.com/webcat/navi/productInfo/pds/t34035_eng.pdf)
- [Softing smartLink SW-HT (HART-IP com DTM)](https://industrial.softing.com/us/products/docker/smartlink-sw-ht.html)
