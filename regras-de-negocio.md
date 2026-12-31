# Regras de negócio

Regras de negócio do sistema. A escala de embarque que vale nas telas está em `frontend/src/dominio/escala.ts` (testes em `frontend/src/dominio/__testes__`); as demais regras do servidor estão em `backend/src/Toveri.Dominio` (testes em `backend/tests/Toveri.Testes`).

## Escala de embarque

| Setor | Escala |
|---|---|
| Ambiental | 42x42, obrigatória no cadastro |
| QC e HSE | 42x42, opcional (preenchida só para quem embarca) |
| Geólogos de Poço | **Escala livre** (embarque a embarque, sem folga calculada; ver abaixo) |
| Manutenção Offshore e Administrativo | Sem escala de embarque |

**Como vale hoje nas telas:** os dias a bordo vêm do cadastro de cada colaborador (padrão 42) e a folga é sempre **1 dia para cada dia a bordo** (inclusive dobra). Mudar a proporção ou o padrão é uma mudança no sistema e vale também para o passado.

**Regra versionada (só no servidor, ainda não usada pelas telas):** o back end tem a escala como cadastro com **versões com data de início de vigência**, para no futuro mudar a regra sem alterar o histórico. Hoje ela só atende à simulação (`/api/escala/simular`, que ainda projeta ciclos pela escala padrão):

| Campo | 42x42 hoje | Para que serve |
|---|---|---|
| Vigente desde | 01/01/2020 | Vale para embarques que começam nessa data ou depois |
| Dias embarcado | 42 | Duração de um embarque padrão |
| Dias de folga | 42 | Folga de um embarque padrão |
| Folga por dia de dobra | 1 | Dias de folga gerados por cada dia de dobra |
| Dias de translado de ida | 1 | Padrão de dias de viagem antes do embarque (trabalhados, sem folga) |
| Dias de translado de volta | 0 | Padrão de dias de viagem depois do último dia a bordo (0 = volta no último dia a bordo) |

Quando as telas passarem a usar essa regra, o RH criará uma versão nova com a data em que ela passa a valer, e os embarques que começaram antes continuarão calculados pela versão antiga.

### Sem embarques automáticos (desde 29/12/2026)

- O sistema **não prevê nem cria embarques sozinho**. Todo embarque é registrado por quem tem acesso de edição (Registrar embarque, na tela Embarques, ou a escala na ficha).
- Depois da folga (na escala livre, depois do último dia trabalhado), o colaborador fica **Aguardando embarque** até o RH registrar o próximo, sem prazo.
- Se o próximo embarque já estiver registrado, o colaborador aparece de **folga** até o fim da folga do anterior e depois **Aguardando embarque · embarca em dd/mm**, até o translado de ida.
- O próximo embarque pode ser registrado com o colaborador ainda a bordo (ou em translado ou stand-by): ele continua **a bordo**, no barco em que está, até o fim do embarque atual. A dobra dada nesse período vai para o embarque em andamento; como ele já não é o último registrado, isso é uma correção de embarque e só aparece para quem corrige embarques.
- O Painel tem o cartão **Aguardando embarque** (só aparece quando há alguém), com quem ainda não fez o 1º embarque e quem terminou a folga. "Próximo embarque" mostra "—" enquanto não houver embarque registrado.
- Aguardando embarque não recebe dobra (não há embarque em andamento) e não gera aviso de embarque.
- O histórico e as exportações param no fim da folga do último embarque registrado: os dias aguardando não contam como trabalhados nem como folga.
- Antes, o sistema previa os ciclos seguintes pela escala padrão (translado no dia seguinte ao fim da folga, embarque no outro dia) e eles apareciam no Painel, na Equipe hoje e nos avisos.

### Escala livre: Geólogos de Poço (desde 10/12/2026)

Os Geólogos de Poço não seguem a 42x42: cada embarque é registrado **embarque a embarque**.

- O RH informa data de embarque e **dias a bordo** de cada embarque (de 1 a 120), na ficha (aba Embarques) ou em **Registrar embarque**, que também lista quem ainda não tem nenhum embarque.
- Translado de ida, stand-by, translado de volta e dobra funcionam como nos outros setores e contam como dias trabalhados.
- **Não há folga calculada**: depois do último dia trabalhado o colaborador fica **Aguardando embarque** até o próximo embarque registrado, sem prazo. Por isso não há folga não gozada nem compensação.
- O histórico e as exportações mostram 0 dia de folga.
- Dobra: só a bordo ou no translado de volta (em terra não há folga a recalcular).
- Implementado nas telas (`frontend/src/dominio/escala.ts`, `SETORES_ESCALA_LIVRE`); o cálculo do back end (`CalculadoraEscala`) só atende à simulação e continua com a regra versionada.

### Translado (nas telas e no back end desde 20/11/2026)

Cada ciclo dos setores com escala (Ambiental, QC, HSE e Geólogos de Poço) tem quatro etapas: **translado de ida → a bordo → translado de volta → folga**.

| Etapa | Padrão | Conta como | Gera folga? |
|---|---|---|---|
| Translado de ida | dia anterior ao embarque (o RH pode informar outra data) | dia trabalhado | não |
| Stand-by (opcional) | 0 dias; o RH informa quantos dias o colaborador ficou em terra depois do translado, antes de subir a bordo | dia trabalhado | não (e não conta como dobra) |
| A bordo | dias da escala + dobra, a partir do embarque (dia 1) | dia trabalhado | sim, 1 por dia |
| Translado de volta | no próprio último dia a bordo (sem dia extra); se for no dia seguinte, o RH informa a data | dia trabalhado | não |
| Folga | começa no dia seguinte ao translado de volta | folga | — |

- Com o padrão, um ciclo 42x42 dura **85 dias** (1 + 42 + 42). O próximo embarque não é previsto: depois da folga o colaborador fica Aguardando embarque até o RH registrar o próximo.
- Exemplo: translado 16/11, embarque 17/11, último dia a bordo 28/12 (volta no mesmo dia), folga de 29/12 a 08/02, aguardando embarque a partir de 09/02.
- Dias trabalhados = dias a bordo + dias de translado + dias de stand-by. O histórico e as exportações mostram as três contagens.
- Embarques já registrados antes da mudança foram recalculados com o padrão (translado de ida no dia anterior, volta no último dia a bordo).
- Ficam gravados como dias: translado de ida (antes do embarque) e de volta (depois do último dia a bordo); assim a dobra não desloca as datas por engano. Nas telas, `ti`/`tv`; no back end, `Embarque.DiasTransladoIda`/`DiasTransladoVolta`.
- **O padrão faz parte da versão da regra** (`DiasTransladoIda` = 1, `DiasTransladoVolta` = 0, de 0 a 10 dias). Embarque sem translado informado usa o padrão da versão vigente; mudar o padrão com uma versão nova não altera o histórico.
- Convocação antecipada: o translado de ida do ciclo seguinte também é dia trabalhado, então entra nos dias de folga **não gozados**. Ex.: folga até 25/03, translado em 15/03 e embarque em 16/03 → 11 dias não gozados.
- O translado de ida de um embarque registrado não pode cair sobre os dias trabalhados do anterior (a bordo ou translado de volta): o cálculo é recusado.
- Compensação de folga começa num dia em que o colaborador está **Aguardando embarque** (depois da folga) e não pode cobrir o translado nem o embarque de um ciclo registrado (ver "Folga não gozada e compensação").

### Stand-by (desde 03/12/2026)

Quando o colaborador já fez o translado de ida, mas por algum motivo precisa ficar mais alguns dias em terra antes de subir ao navio, esses dias são **stand-by**.

- Ficam entre o translado de ida e o embarque: **translado de ida → stand-by → a bordo → translado de volta → folga**.
- Contam como **dia trabalhado**, mas **não geram folga** e **não contam como dobra** (a dobra e a folga continuam calculadas só sobre os dias a bordo).
- O RH informa o número de dias (de 0 a 30) em **Registrar embarque**, nos campos da escala da ficha ou na edição do embarque (ficha, aba Embarques). A data de translado de ida informada continua sendo o 1º dia de viagem; os dias de stand-by são os últimos antes do embarque. Sem data de translado, ele fica no dia anterior ao stand-by.
- Os dias de stand-by precisam caber entre o translado de ida e o embarque; se não couberem, o registro é recusado.
- Exemplo: translado 01/12, stand-by de 02/12 a 04/12 (3 dias), embarque 05/12 com 42 dias a bordo → último dia a bordo 15/01, folga de 16/01 a 26/02 (42 dias), 46 dias trabalhados (42 + 1 + 3).
- Durante o stand-by o colaborador aparece como **Stand-by** (Equipe hoje, Painel, ficha) e entra no cartão "Em translado ou stand-by hoje" do Painel (o cartão só aparece quando há alguém em translado ou stand-by). Não recebe dobra pela Equipe hoje nesse período.
- Gravado em dias: `sb` nas telas (ausente = 0); no back end, `Embarque.DiasStandBy`.
- Histórico, Excel e PDF trazem a coluna/quadro de stand-by e somam esses dias nos trabalhados.

### Cálculo

- O dia do embarque conta como o dia 1 a bordo.
- Folga = dias embarcados × (dias de folga ÷ dias embarcado) + dias de dobra × folga por dia de dobra, arredondada para o dia mais próximo. Na 42x42, um dia de folga para cada dia a bordo, inclusive na dobra.
- Depois do último dia de folga: **Aguardando embarque** até o próximo embarque registrado (nenhum é previsto).

### Casos especiais

| Situação | Comportamento |
|---|---|
| Embarque registrado começa **durante a folga** do anterior (convocação antecipada) | A folga que sobrou vira **folga não gozada** e entra no saldo a compensar |
| Embarque registrado começa **antes do fim** do embarque anterior (translado de volta incluído) | Recusado ao registrar, corrigir ou dar dobra: os dados ficariam inconsistentes |
| Embarque registrado começa **depois** do fim da folga | Os dias entre o fim da folga e o novo embarque aparecem como **Aguardando embarque** |

### Folga não gozada e compensação

Nas telas desde 29/12/2026 (`frontend/src/dominio/escala.ts`: `folgasNaoGozadas`, `saldoFolga`, `erroCompensacao`; compensações na coleção `comp`, chave `pid|ini`).

A folga não gozada é compensada mais à frente, conforme o cronograma do projeto e a disponibilidade. O RH registra a compensação com a data de início e a quantidade de dias:

- **Folga não gozada** = do 1º dia do translado de ida do embarque seguinte até o último dia de folga que o anterior teria. Ex.: folga até 25/03, translado em 15/03 → 11 dias.
- Em **Registrar embarque**, um aviso mostra antes de salvar quando o embarque é uma convocação antecipada e quantos dias vão para o saldo.
- **Saldo** = folga não gozada acumulada − dias já compensados. Não é possível compensar mais do que o saldo.
- Onde: ficha do colaborador, aba **Embarques**, bloco **Folga não gozada** (origem de cada saldo, compensações, saldo e o formulário "Registrar compensação" com início, dias e observação opcional).
- A compensação **começa depois da folga** (período "Aguardando embarque"). Como nenhum embarque é criado sozinho, ela não "adia" um embarque previsto: o próximo embarque é registrado pelo RH depois dela.
- Não pode começar no meio de um embarque ou de uma folga, nem cobrir um embarque já registrado (com o translado de ida), nem outra compensação.
- Registrar, corrigir ou dar dobra num embarque cujo período (do translado de ida ao fim da folga) cairia sobre uma compensação é recusado.
- Durante a compensação, o colaborador aparece como **Folga compensatória** (Equipe hoje, Colaboradores, Projetos) e entra no cartão **De folga hoje** do Painel.
- Quem tem acesso de edição registra; só **Acesso total** apaga uma compensação (o servidor recusa a exclusão para os demais). Os dias apagados voltam para o saldo.
- Escala livre (Geólogos de Poço) não tem folga calculada, então não tem folga não gozada.

### Situações possíveis na escala

| Situação | Quando |
|---|---|
| Sem escala | Nenhum embarque registrado |
| Aguardando embarque | Ainda não fez o 1º embarque registrado, ou a folga acabou e o próximo embarque ainda não foi registrado (ou começa mais à frente) |
| Translado de ida | Viajando para o embarque (dia trabalhado, sem folga) |
| Stand-by | Em terra depois do translado, aguardando para subir a bordo (dia trabalhado, sem folga e fora da dobra) |
| Embarcado | A bordo, incluindo dias de dobra |
| Translado de volta | Voltando do embarque depois do último dia a bordo (dia trabalhado, sem folga) |
| Folga | Folga do embarque |
| Folga compensatória | Compensando folga não gozada |

### Correção de embarques já registrados

- Só quem está na lista de **correção de embarques** (`Toveri__CorrecaoEmbarques`, hoje só o Admin RH) corrige (data de embarque, dias a bordo, dobra, translados, stand-by e barco) ou apaga um embarque já registrado. Os demais continuam registrando embarques novos e ajustando o embarque atual (dobra pela tela Equipe hoje, translado).
- A correção não pode sobrepor outro embarque registrado do mesmo colaborador (do translado de ida ao de volta) e segue os mesmos limites do registro (translado de até 10 dias).
- O colaborador mantém ao menos um embarque registrado (corrige-se em vez de apagar).
- Se o embarque corrigido ou apagado for o mais recente, a escala do colaborador passa a seguir o registrado mais recente.
- O servidor descarta a correção vinda de quem não está nessa lista e registra na auditoria cada correção (quem, quando, antes e depois) e cada tentativa bloqueada.

### Dobra pela tela Equipe hoje

- O botão **Dobra** aparece para quem está **a bordo, no translado de volta ou de folga** desse embarque (não para quem está no translado de ida, aguardando embarque ou de férias). Fica liberado para todo o RH.
- A dobra vai para o embarque atual (o que está em andamento ou acabou de terminar): o último dia a bordo avança e a folga é recalculada (1 dia de folga por dia de dobra).
- Se a dobra fizer o último dia a bordo passar de hoje para alguém que está de folga, a tela avisa (o colaborador voltaria a aparecer como embarcado).

### Embarques na ficha do colaborador

- A lista mostra os embarques registrados; um embarque registrado que ainda não começou aparece como **Agendado**. O sistema não prevê embarques.
- Cada embarque tem **Dobra** (abre a edição com o cursor na dobra) e o **lápis** (editar). Um embarque que veio só dos campos da escala (dados antigos, "Pela escala") também pode ser editado: ao salvar, passa a ser registrado com os mesmos dados.
- Ao mudar dias a bordo ou dobra, o translado de volta acompanha o novo último dia a bordo (mesma distância).
- **Mudar a data nos campos da escala da ficha:** se a nova data cair dentro do embarque atual (até o translado de volta), é uma correção dele e o registro é atualizado; se for depois do fim do embarque atual, é um novo embarque (o anterior fica no histórico). Ao salvar a ficha, o embarque atual sempre fica registrado.

## Validade de cursos e exames

A data de validade é o último dia válido.

**Exames** (ASO e Norueguês / OEUK / ENG1) ficam separados dos cursos: têm bloco próprio na tela Cursos (cada curso tem o seu, com gráfico circular por situação), cartões próprios no Painel e as faixas do ASO (vencido, até 60 dias, 61 a 90 dias, em dia). No Painel, os cartões "ASOs a vencer" e "Norueguês a vencer" contam quem vence em **até 90 dias** (as duas faixas juntas), como os cursos.

**Norueguês / OEUK / ENG1**: exame médico offshore com validade de **2 anos**. O RH informa a data do exame e a validade é calculada sozinha (mesmo dia, 2 anos depois; exame em 29/02 vence em 28/02). A validade continua editável. No back end: `TipoCurso.EhExame` e `MesesDeValidade` = 24; a data fica em `CursoColaborador.DataExame` (nas telas, `exame`).

| Faixa | Regra padrão |
|---|---|
| Vencido | Validade antes de hoje |
| Urgente | Vence em até 60 dias |
| Atenção | Vence em até 90 dias |
| Em dia | Mais de 90 dias |

Os prazos de 60 e 90 dias são configuráveis.

## Projetos (desde 03/12/2026)

- Cada projeto tem nome (único), **setor** e situação: **ativo** (aparece no Painel) ou **encerrado** (fica só na tela Projetos, depois dos ativos).
- Cada colaborador fica em **um** projeto, escolhido na ficha (Dados pessoais > Projeto). A ficha só oferece os projetos **ativos do mesmo setor** do colaborador (e o atual, se tiver sido encerrado). Trocar o setor tira o projeto; a ficha não grava projeto de outro setor.
- A equipe do projeto são os colaboradores ligados a ele, em qualquer situação: a bordo, em translado, stand-by, de folga, de férias ou sem escala.
- A lista vem nessa ordem (a bordo, translado/stand-by, folga, férias, sem escala) e em ordem alfabética dentro de cada grupo. Dois projetos do mesmo setor têm equipes separadas.
- No Painel, o cartão **Projetos ativos** substituiu o antigo "Equipe embarcada" (que repetia "Embarcados hoje"). Com um só projeto ativo, ele já vem escolhido.
- A equipe do projeto no Painel aparece **um grupo por vez** (a bordo; translado ou stand-by; de folga; de férias; sem escala), escolhido clicando no número do grupo. Abre em "A bordo" ou, se não houver ninguém a bordo, no primeiro grupo com alguém; o grupo escolhido continua ao trocar de projeto, se tiver alguém.
- Remover projeto é só para Acesso total (o servidor recusa para "Edição, sem exclusão"). Remover **não altera os cadastros** dos colaboradores: quem estava no projeto só passa a aparecer sem projeto (o aviso diz quantos), e os demais dados ficam como estavam.

## Avisos de vencimento por e-mail

- Itens: cursos/certificados, ASO e Norueguês / OEUK / ENG1 (os que têm validade no sistema). CNH e passaporte não têm validade no sistema e ficam fora dos avisos (decisão do RH em 29/12/2026).
- **Desde 23/12/2026 (pedido do RH):**
  - **Resumo semanal, toda segunda-feira a partir das 10h** (horário de Brasília): tudo o que já venceu (até ser renovado) e o que vence nos próximos **90 dias**, a mesma janela dos cartões do Painel. Assunto "Resumo semanal de vencimentos - dd/mm/aaaa (N itens, X vencidos)".
  - **Alerta "Vence hoje"** de terça a sexta: só sai se algum item vence naquele dia, com "⚠️ VENCE HOJE: <curso> de <colaborador>" no assunto (ou "⚠️ VENCEM HOJE: N cursos e exames") e faixa vermelha no topo. Sem nada vencendo no dia, nada sai.
  - **Sexta junta o fim de semana:** o alerta de sexta traz também o que vence no sábado e no domingo ("⚠️ VENCE NO SÁBADO: …", "⚠️ VENCEM HOJE E NO FIM DE SEMANA: N cursos e exames - dd/mm a dd/mm"), cada linha com o dia em destaque. **Sábado e domingo não enviam e-mail.**
  - O que vence numa segunda entra no próprio resumo, com faixa vermelha no topo, a linha em vermelho e "⚠️" no assunto.
  - Antes eram marcos (90, 60, 30, 15 e 7 dias, no dia, no dia seguinte e semanal depois de vencido), enviados em qualquer dia.
- No máximo um e-mail por destinatário por dia, com os itens dos setores que ele acompanha; quem está em "Todos os setores" recebe tudo, inclusive colaboradores sem setor. Um setor sem ninguém cadastrado (nem em "Todos os setores") não gera e-mail.
- Os inativos continuam nos e-mails (no Painel, não).
- **"Enviar resumo agora para todos"** (Acesso total, pede um segundo clique para confirmar): reserva para quando o envio automático falhar. Manda na hora o resumo semanal, com os dados de hoje, para todos os destinatários (cada um com os setores que acompanha). Fica registrado como "Enviado pelo botão" e na auditoria; quem recebeu não recebe de novo o automático do mesmo dia (o resumo já traz tudo o que o alerta traria).
- "Enviar teste para mim" manda o resumo semanal com os dados de hoje e os itens de todos os setores, mesmo os sem destinatário. A tela mostra a prévia de hoje e a do próximo resumo de segunda.
- Destinatários só do domínio da empresa; quem altera a lista fica na auditoria. Cada envio fica registrado (até 5 tentativas no dia se o Microsoft 365 recusar).

## Comunicados do Portal TOVERI (desde 23/12/2026)

- Só o **Acesso total** cadastra, edita, exclui e vê quem deu ciência (menu Comunicados).
- **Aviso:** aparece no portal a partir da data e hora de publicação (em branco = na hora) até o fim do dia escolhido em "Sai do ar depois de" (horário de Brasília); sem essa data, fica até ser excluído. Situações: Agendado, No ar, Expirado.
- **Aniversário:** aparece no portal só no dia (horário de Brasília); com "Repetir todo ano", em todo ano nesse dia e mês (29/02 vira 28/02 nos anos sem 29). Sem título ou mensagem, usa "Feliz aniversário, {primeiro nome}!" e um texto padrão. Situações: Hoje, Agendado, Já passou.
- **Ciência:** cada pessoa confirma no portal, com o próprio login Microsoft da TOVERI (convidados não). Vale **uma vez por pessoa** e só enquanto o aviso está no ar; aniversários não pedem ciência. A tela mostra só quem confirmou (nome, e-mail, data e hora), não quem falta.
- Excluir tira do portal e da lista, mas o registro e as ciências continuam no banco e na auditoria. Editar mantém as ciências já dadas.

## Avisos de embarque

Aparecem para quem está embarcado, ou tem embarque **registrado** começando em até 30 dias (configurável). Entram os cursos e ASO que vencem até o último dia a bordo desse embarque:

- **Crítico:** já vencido, ou vence antes de o colaborador embarcar.
- **Atenção:** vence durante o embarque.

## Documentos e cursos obrigatórios

Cadastros por setor, carregados com as regras do protótipo:

- **Todos os setores:** RG/CPF/CNH, certidão de nascimento ou casamento, título de eleitor e CTPS (menos QC, HSE e Geólogos de Poço), comprovante de residência (menos QC, HSE e Geólogos de Poço), comprovante de escolaridade e as três vacinas (Covid-19, DT e febre amarela; menos Geólogos de Poço). Passaporte e PIS entram só se o colaborador tiver.
- **Docs Toveri (Ambiental e Administrativo; não Manutenção Offshore, QC, HSE e Geólogos de Poço):** fichas internas anexadas depois da contratação (Dados Pessoais, Contato de Emergência, Dados Bancários, Autodeclaração de Raça, Política de Drogas e Álcool). Opcionais: não geram pendência.
- **Ambiental:** também Work Citation, os cursos CBSP e THUET/BOSIET/FOET e o exame Norueguês/OEUK/ENG1. O **Certificado PAM** e o **CTF Ibama** são opcionais: continuam na ficha para preencher e anexar, mas não ficam pendentes.
- **QC e HSE (desde 07/12/2026):** os mesmos documentos e cursos do Ambiental e a mesma escala 42x42, **sem** Docs Toveri, título de eleitor, CTPS, CTF Ibama e comprovante de residência (esses campos não aparecem na ficha desses setores). Desde 09/12/2026 o endereço (rua, número, bairro, cidade e CEP) também fica oculto e não entra em "Cadastros incompletos"; um endereço já gravado continua guardado e aparece na pasta. Desde 10/12/2026 a escala de embarque e o contato de emergência continuam na ficha, mas são **opcionais**: em branco não viram pendência (a escala, se preenchida, gera os embarques normalmente).
- **Geólogos de Poço (desde 10/12/2026):** as mesmas regras de QC e HSE, **sem** o exame Norueguês/OEUK/ENG1 (NMD) e **sem** as vacinas: a seção Vacinas não aparece na ficha nem no PDF e o comprovante de vacinação não é cobrado.
- **Manutenção Offshore (desde 09/12/2026):** os documentos básicos e os cursos obrigatórios Resgate em Altura - Operador (2 anos), NR 06, NR 20, NR 26, NR 33, NR 34 Inicial e NR 34 Máquinas Rotativas, Tratamento e Pintura (1 ano cada), NR 35 (2 anos), FIT TEST (1 ano) e ASO (1 ano). **Resgate em Altura - Líder** (2 anos) é opcional: aparece sozinho na ficha, logo depois dos obrigatórios, sem contar como pendência e podendo ficar em branco. Nesses cursos e no ASO a ficha pede a **data do curso** (ou do exame) e calcula a validade (mesmo dia, 1 ou 2 anos depois; 29/02 vira 28/02), que pode ser ajustada. Nos outros setores o ASO continua com a validade digitada. O certificado de cada curso conta como entregue no próprio campo do curso.
- **ASO:** obrigatório para todos os setores (nas telas desde 29/12/2026; antes, só na Manutenção Offshore), mas **só depois da admissão**. Na ficha (seção Cursos), o ASO aparece sempre na primeira linha, antes dos cursos obrigatórios do setor (também quando é adicionado pelo botão "Adicionar ASO"). Quem está em pré-admissão não aparece com o ASO pendente.

Qualquer documento ou curso pode ser marcado como "somente após admissão" no cadastro de requisitos.

Um documento substituído por um arquivo novo continua guardado no histórico.

## Pré-admissão

O colaborador em **pré-admissão** está cadastrado, mas ainda não contratado (até 29/12/2026 chamado de "standby"; não confundir com o **stand-by** da escala, os dias em terra antes de subir a bordo). Ao registrar a data de admissão, os requisitos "somente após admissão" (como o ASO) passam a ser cobrados.

Nas telas (desde 29/12/2026; `frontend/src/dominio/documentos.ts`: `emPreAdmissao`, `SOMENTE_APOS_ADMISSAO`; campos `adm` e `pre` da pessoa):

- A ficha (Dados pessoais, depois de Setor e Projeto) tem **Data de admissão** e a marca **Em pré-admissão**. Uma exclui a outra: informar a data desmarca a pré-admissão, e marcar a pré-admissão apaga a data.
- **Ficha nova:** só salva com a data de admissão ou com a pré-admissão marcada.
- **Cadastros anteriores a 29/12/2026** (sem data e sem a marca) contam como **admitidos**: o ASO continua cobrado e o RH preenche a data aos poucos. Diferente do back end (`Colaborador.EmPreAdmissao`, que considera pré-admissão qualquer um sem data); quando os cadastros forem para o banco definitivo, os sem data e sem a marca precisam entrar com uma data ou como admitidos.
- Em pré-admissão, o ASO **não vira pendência** (ficha, contagem da seção Cursos, etiqueta de documentos pendentes na lista de Colaboradores, pasta e dossiê) e um ASO já cadastrado **não entra nos cartões de ASO do Painel**. Os avisos de vencimento por e-mail continuam incluindo, como fazem com os inativos.
- A lista de Colaboradores mostra a etiqueta **Pré-admissão**; a ficha em texto (pasta) traz a linha "Admissão".

## Cadastro de colaboradores

- O **e-mail é opcional** (desde 09/12/2026): em branco não entra em "Cadastros incompletos"; se preenchido, precisa ter formato válido.
- A ficha pode ser salva incompleta: só o **nome** é obrigatório. Os campos em branco não impedem salvar; ao salvar, o sistema avisa o que ficou faltando (RG, CPF, nome da mãe, celular, contato de emergência (menos QC, HSE e Geólogos de Poço), endereço (menos QC, HSE e Geólogos de Poço), setor e, no setor Ambiental, a escala). Enquanto faltar algo, o colaborador aparece em **Cadastros incompletos** no sino de avisos, com o botão "Abrir ficha"; o aviso some sozinho quando o cadastro é completado. Um campo preenchido de forma errada (CPF, PIS, e-mail, celular ou CEP com formato inválido) ainda impede salvar.
- Nos setores com escala (Ambiental, QC, HSE e Geólogos de Poço) sem escala informada, o colaborador é salvo sem escala (sem embarque registrado).
- **Colaborador inativo** (desde 21/12/2026): do quadro, mas fora de projeto embarcado. O botão Inativar/Reativar fica na ficha do colaborador, ao lado de "Remover colaborador" (campo `inativo` na pessoa); vale na hora, sem precisar salvar a ficha. Os cursos e exames do inativo **continuam na tela Cursos** (com a etiqueta Inativo), mas **não entram nos cartões do Painel** (cursos vencidos e a vencer, ASO e Norueguês). Escala, embarques, ficha e pasta não mudam. Os avisos de vencimento por e-mail ainda incluem os inativos.

## Leitura de documentos anexados

Ao anexar um documento pelo clipe, o sistema reconhece o texto do arquivo no próprio navegador (Tesseract e pdf.js; nenhum dado sai do computador e não há custo) e preenche **somente os campos vazios**:

| Documento | Campos |
|---|---|
| RG / CPF / CNH (anexado pelo clipe do campo Nome; desde 09/12/2026 RG e CPF não têm clipe próprio) | CPF, RG (nº do documento) e, na CNH, o nome completo |
| Nº do PIS | PIS |
| Título de eleitor | número do título |
| Passaporte | número do passaporte |
| Comprovante de residência | CEP |
| Certificado de curso / ASO | validade (só a data logo após "validade", "válido até", "vencimento", "expiry"...) e, nos cursos com validade fixa, a data de realização (veja abaixo) |

- **Data de realização** (cursos com validade fixa: Norueguês e os cursos e ASO da Manutenção Offshore): a data depois de "realizado em", "realização", "concluído em", "ministrado", "período", "data do curso/exame/treinamento"; num período ("de 10/03/2026 a 12/03/2026"), o último dia. Se não houver, vale a data de emissão; sem nenhuma dessas palavras, só se o certificado tiver uma única data. Aceita "10/03/2026", "10 MAR 2026" e "10 de março de 2026". A validade é calculada (1 ou 2 anos depois); se o certificado também trouxer uma validade impressa diferente da calculada, um aviso pede para conferir. A validade impressa nunca é tomada como data de realização. Na leitura com IA vale a mesma regra.
- CPF, PIS e título só são preenchidos se os dígitos verificadores baterem. O RG não tem dígito verificador: é o campo com mais chance de vir com um dígito errado e precisa ser conferido.
- Se o documento tiver mais de um valor possível (ex.: conta de luz com o CEP da empresa e o do cliente), nada é preenchido e o aviso mostra os valores encontrados.
- Se o campo já tiver um valor diferente do documento, ele não é trocado; o aviso pede para conferir.
- Ao terminar, um aviso rápido lista os campos preenchidos ("Lido do documento: CPF, RG. Confira antes de salvar."). Desde 09/12/2026 os campos não ganham mais a marca "Lido do documento, confira" na ficha (poluía a tela). Nada é salvo sem o RH clicar em Salvar.
- Nomes de mãe e pai e endereço não são lidos: são textos livres que só uma IA conseguiria separar com segurança. O **nome do colaborador** só é lido das linhas de código do rodapé da CNH e do passaporte ("ANA<<MARIA<…"), sem acentos; preenche só se o campo Nome estiver vazio.
- O **nº do documento** é reconhecido pelo número seguido do órgão emissor ("201234567 SSP SP", inclusive colado: "SSPSP") ou pelo primeiro número depois de "Registro Geral" / "Doc. Identidade".
- **Leitura em duas etapas:** a 1ª é rápida (1 a 3 s). Se faltar o campo principal (CPF ou RG no documento de identidade; o número nos demais; a validade nos certificados), vem a 2ª, mais lenta (10 a 15 s): lê as imagens que estão dentro do PDF na resolução original (ex.: o cartão da CNH digital, que traz só a assinatura como texto) ou a foto ampliada, em tons de cinza. O que a 2ª achar vale mais que a 1ª.
- Testado com uma CNH digital real (imagem e PDF): nome, CPF e nº do documento lidos corretamente.
- O CPF é validado pelos dígitos verificadores e não pode se repetir.
- Colaboradores não são apagados: o desligamento é registrado por data e o histórico é mantido. O banco recusa apagar qualquer registro que tenha histórico ligado a ele.

## Fim de embarque e dobra (aviso)

- Quem tem **Acesso total** é avisado **1 dia antes** do último dia previsto a bordo, no topo do Painel e no sino, para dizer se a pessoa vai dobrar. Se esse dia cair no sábado ou no domingo, o aviso aparece na **sexta anterior** (feriados não entram na conta).
- O aviso fica aberto até alguém responder; a resposta vale para todos e pode ser reaberta. Com a dobra, um aviso novo aparece 1 dia antes do novo fim.
- Embarques terminados há mais de **15 dias** e pessoas inativas não geram aviso.

## Renovação de cursos e exames em andamento

- Num curso ou exame vencido ou a vencer, o RH pode marcar a **data da renovação** (campo `renova` do curso). É só um acompanhamento: não muda a validade nem os avisos.
- Ao lançar uma validade maior, a marca sai sozinha. Se a data passar sem a validade nova, a linha pede para conferir.

## Pessoas no projeto

- Em Projetos, **Adicionar pessoas** coloca vários colaboradores de uma vez. Só aparecem ativos do mesmo setor do projeto (a mesma regra da ficha); quem está em outro projeto passa para este.
