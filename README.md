# TOVERI - Gestão de Pessoas

Sistema de RH para controlar a escala de embarque, as dobras, o vencimento de cursos e ASO e os documentos dos colaboradores.

**Em produção:** https://toveri-gestao-pessoas.azurewebsites.net (login com a conta Microsoft da TOVERI; acesso só para e-mails liberados).

## Situação atual

| Parte | Situação |
|---|---|
| Telas | React + TypeScript, portadas do protótipo, servidas pela própria API |
| Back end | API em .NET 10 no Azure App Service (Brazil South) |
| Login | "Entrar com Microsoft" (Entra ID, só contas da TOVERI) + lista de e-mails liberados |
| Dados | Compartilhados entre todos os usuários (SQLite no App Service), com auditoria de alterações e de arquivos abertos |
| Documentos | Anexos de até 20 MB (PDF ou imagem), com cópia automática para a pasta do RH no SharePoint |
| Regras de escala | Escala 42x42 com translado de ida e de volta, stand-by, Aguardando embarque e folga não gozada com compensação nas telas; vigência da regra só no back end, ainda não ligada às telas (ver abaixo) |
| Testes | Back end (xUnit) e telas (Vitest); os do back end rodam no GitHub a cada envio |

## Estrutura do repositório

| Pasta | Conteúdo |
|---|---|
| `frontend/` | Telas em React, ligadas à API ([detalhes](frontend/README.md)) |
| `backend/` | API em .NET 10, regras de negócio e banco de dados ([detalhes](backend/README.md)) |
| `infra/` | Publicação no Azure e liberação no Microsoft 365 ([detalhes](infra/README.md)) |
| `docs/` | [Regras de negócio](docs/regras-de-negocio.md) |
| `index.html` | Protótipo original (página única, sem servidor), mantido como referência |
| `referencia/servidor-python/` | Primeiro servidor do protótipo, usado como especificação |

## O que o sistema faz

**Menu lateral**
- No rodapé, dois botões só com ícone, no estilo da Central de Controle do macOS: **Aparência** (alterna entre modo claro e escuro) e **Transparência** (abre um painel de vidro com o ajuste, de opaco a transparente; fecha com Esc ou clicando fora). As duas escolhas ficam guardadas no navegador; sem escolha, a aparência segue a do sistema operacional. Com o menu recolhido, os botões ficam um embaixo do outro e o painel abre ao lado.
- **Visual Liquid Glass (macOS 27)** em todo o sistema: menu lateral, cabeçalho, painéis, cartões, blocos de cursos, janelas, menus suspensos e aviso de rodapé são de vidro translúcido e desfocado, sem sombra nem borda, só com um fio de luz por dentro da borda (em cima e embaixo) e um reflexo diagonal leve nos cantos superior e inferior, para dar profundidade e mostrar até onde vai cada bloco; botões e campos seguem o mesmo material. Tudo acompanha o ajuste de Transparência e o "reduzir transparência" do sistema operacional; navegadores sem desfoque mostram as superfícies opacas.

**Painel**
- Resumo: embarcados hoje, de folga hoje e projetos ativos (sempre visíveis), em translado ou stand-by hoje e **aguardando embarque** (cada um só aparece quando há alguém nessa situação), e cartões de pendência de cursos, ASO e Norueguês, que **só aparecem quando há alguma** (vencidos ou vencendo em até 90 dias) (sem pendências, uma linha avisa que está tudo em dia).
- **Projetos ativos:** o cartão abre a lista dos projetos ativos à esquerda (com o número de colaboradores de cada um; o primeiro já vem aberto) e, à direita, o projeto escolhido: números a bordo, em translado ou stand-by e de folga (férias e sem escala quando houver), uma barra com a proporção e a equipe do projeto (os colaboradores ligados a ele na ficha), com barco, situação e próxima data. A lista mostra **um grupo por vez**: clicar num dos números (a bordo, translado ou stand-by, de folga, férias, sem escala) mostra só as pessoas daquele grupo; abre em "A bordo" (ou no primeiro grupo com alguém), e os números zerados ficam apagados.
- Gráfico de cursos por situação (vencidos, vencem em até 90 dias, em dia). Clicar numa coluna expande a lista de cursos daquela situação.
- Ícone de sino com os avisos:
  - **Cadastros incompletos**: colaboradores com informações faltando, com o que falta e o botão "Abrir ficha". Some sozinho quando o cadastro é completado.
  - Cursos que vencem durante um embarque em curso ou registrado para os próximos 30 dias. Cada aviso pode ser marcado como **Resolvido** (e reaberto depois).

**Embarques**
- Registro de embarque (tela Embarques): só colaborador, barco, translado de ida, dias de stand-by (0 por padrão) e data de embarque. Os dias a bordo seguem a escala do colaborador e a volta fica no último dia a bordo; a tela mostra a folga conquistada e as datas de translado e embarque. Dias, dobra e volta diferentes se ajustam na ficha do colaborador, aba Embarques.
- **Escala livre (Geólogos de Poço):** não seguem a 42x42. O RH registra cada embarque quando ele acontece, informando também os **dias a bordo**; o sistema não calcula folga. Depois do embarque o geólogo aparece **aguardando embarque** até o próximo registro (na Equipe hoje e no Painel, "Próximo embarque" fica "—"). O primeiro embarque pode ser registrado pela ficha ou direto em Registrar embarque.
- Tabela "Equipe hoje" com a situação de cada pessoa e o ponto em que está no ciclo, com **filtro por setor** (cada setor mostra quantos colaboradores com escala tem).
- Botão **Dobra** para somar dias a um embarque em andamento.
- Histórico por setor, colaborador e período, com exportação para Excel e PDF. O **filtro por setor** limita a tabela, a lista de colaboradores e o que vai para o Excel e o PDF. O PDF (A4, dentro das margens) traz o logo da TOVERI, o nome de cada colaborador em destaque com setor e função, os totais do período (dias a bordo, dobra, translado, stand-by quando houver, trabalhados e folga) e uma tabela com um embarque por linha (barco, translados, dias a bordo, dobra, folga e origem); os embarques "Pela escala" aparecem em cinza e, se a tabela passar de página, o cabeçalho se repete.

**Barcos** (submenu de Projetos: aparece no menu lateral com a tela Projetos ou Barcos aberta, como "Equipe hoje" em Embarques)
- Cadastro de barcos (nome, tipo e observações).
- Para cada barco: quem está a bordo hoje, próximos embarques em 30 dias e quem está de férias.

**Cursos e exames**
- **Um bloco por curso** (ASO e Norueguês primeiro, depois os cursos em ordem alfabética); no topo ficam só os botões Novo curso, Novo ASO e Novo Norueguês. Cada bloco tem, à esquerda, as situações de validade numeradas com a quantidade de colaboradores e, à direita, um **gráfico circular** com a proporção de cada situação; as fatias têm pontas arredondadas, e o centro mostra o total ou, passando o mouse ou escolhendo uma situação, a quantidade dela. Clicar numa situação (ou no gráfico) abre, dentro do bloco, a lista de colaboradores com validade, situação e Editar. Os exames (**ASO** e **Norueguês / OEUK / ENG1**) têm as faixas de 60 e 90 dias; o Painel tem cartões de vencidos e a vencer para cada um.
- Cadastro de curso ou exame com validade e certificado anexado. No **Norueguês**, informa-se a data do exame e a validade é calculada sozinha (2 anos depois), podendo ser ajustada. Os cursos e o ASO da **Manutenção Offshore** funcionam igual: informa-se a data do curso (ou do exame) e a validade sai pela regra do curso.

**Colaboradores**
- Lista em ordem alfabética com busca, situação (embarcado, folga ou férias), situação dos cursos e documentos pendentes. Mostra **10 colaboradores por página**, com os botões Anterior, número da página e Próxima e o aviso "Mostrando 1–10 de N colaboradores"; a busca procura em todos e volta para a 1ª página. Ao lado da busca, o filtro **Setor** mostra só os colaboradores de um setor (com a quantidade de cada um; "Sem setor" aparece quando há alguém sem setor) e combina com a busca, que também procura pelo nome do setor e do projeto.
- O e-mail do colaborador é opcional (não conta como pendência).
- **Inativar / Reativar:** botão na ficha do colaborador, ao lado de "Remover colaborador", para quem é do quadro mas não está alocado em projeto embarcado. O inativo ganha a etiqueta **Inativo** na ficha, na lista e na tela Cursos; os cursos e exames dele continuam em **Cursos**, mas deixam de ser cobrados nos cartões do **Painel** (cursos, ASO e Norueguês). Reativar volta a cobrança. A ficha, a pasta e o histórico não mudam.
- Ficha dividida em seções: Dados pessoais, Cursos, Embarques, Vacinas e Docs Toveri. Na seção Cursos, o **ASO fica sempre em primeiro**, seguido dos cursos obrigatórios do setor. Pode ser salva incompleta (só o nome é obrigatório).
- Vacinas: data de cada uma das três vacinas e **um único anexo** com os três comprovantes (fichas antigas com três arquivos separados continuam valendo).
- Projeto: escolhido em Dados pessoais, entre os projetos ativos do setor do colaborador; aparece na lista de colaboradores, na pasta, na ficha (PDF e .txt) e define a equipe do projeto no Painel.
- Setores: Ambiental, Administrativo, Manutenção Offshore, **QC**, **HSE** e **Geólogos de Poço**. QC e HSE seguem o Ambiental (mesmos documentos, cursos e escala 42x42), sem Docs Toveri, título de eleitor, CTPS, CTF Ibama e comprovante de residência (os campos de endereço ficam ocultos e não contam como pendência). Neles a escala de embarque e o contato de emergência são opcionais. Geólogos de Poço seguem QC e HSE, sem o Norueguês/OEUK/ENG1 e sem as vacinas (a seção Vacinas não aparece na ficha nem no PDF), e com **escala livre** (ver Embarques).
- Docs Toveri (Ambiental e Administrativo): só anexos, sem campos, das fichas internas anexadas depois da contratação: Dados Pessoais, Contato de Emergência, Dados Bancários, Autodeclaração de Raça e Política de Drogas e Álcool. São opcionais (não contam como pendência) e aparecem na pasta do colaborador e no dossiê.
- **Pasta do colaborador:** todos os dados, documentos obrigatórios e anexos, com três downloads (a janela fecha ao clicar fora dela ou com Esc, sem botão Fechar):
  - **Dossiê (PDF):** a ficha seguida de todos os documentos anexados num único arquivo, com índice das páginas. PDFs entram inteiros (os protegidos, como CNH digital e comprovantes de banco, entram como imagem de cada página, para não saírem em branco); imagens entram numa página A4 com o nome do documento (na orientação certa); um anexo que não abre vira uma página de aviso.
  - **Só a ficha (PDF):** logo da TOVERI, dados pessoais, cursos e exames com validade e vacinas (as listas de documentos ficam só no dossiê).
  - **Ficha (.txt).**
- **Leitura de documentos:** ao anexar RG/CNH (no clipe do Nome), PIS, título de eleitor, passaporte, comprovante de residência ou certificado de curso/exame, o sistema lê o arquivo **no próprio navegador** (nada é enviado para fora, sem custo) e preenche os campos vazios: nome (da CNH/passaporte), CPF, RG, PIS, título, passaporte, CEP e validade. Nos cursos com validade fixa (Norueguês e os cursos e ASO da Manutenção Offshore), lê a **data de realização** do certificado ("realizado em", "concluído em", o último dia de um período ou, sem outra, a data de emissão) e calcula a validade (1 ou 2 anos). Se a leitura rápida não achar o principal, faz uma 2ª leitura detalhada (até ~15 s), que lê a imagem do cartão dentro do PDF da CNH digital. Ao terminar, um aviso rápido lista o que foi lido ("Lido do documento: …"); os campos não ganham marca na ficha. Nomes de mãe/pai e endereço não são lidos.
- Clipe de anexo ao lado de cada campo. O documento de identidade (RG, CPF ou CNH) é anexado **só pelo clipe do Nome completo** e vale para RG e CPF (esses dois campos não têm clipe). O clipe fica azul quando há arquivo; clicar nele abre um menu pequeno, por cima da ficha, com o nome do arquivo e as opções **Trocar arquivo**, **Ler documento** (com a leitura automática desligada) e **Remover** (sem a linha "Anexado · Remover" embaixo do campo, que mexia no tamanho da página). Os documentos obrigatórios do setor ficam marcados nos próprios campos, com contador de pendências em cada seção.
- No setor **Ambiental**, a escala (barco, data de embarque e dias) aparece como pendência; em **QC**, **HSE** e **Geólogos de Poço** ela pode ser preenchida, mas é opcional. Os cursos CBSP e THUET/BOSIET/FOET são cobrados nesses quatro setores, e o Norueguês/OEUK/ENG1 em todos menos Geólogos de Poço. O Certificado PAM é opcional.
- Para o setor **Manutenção Offshore**, a ficha já abre com os cursos obrigatórios: Resgate em Altura - Operador (2 anos), NR 06, NR 20, NR 26, NR 33, NR 34 Inicial e NR 34 Máquinas Rotativas, Tratamento e Pintura (1 ano cada), NR 35 (2 anos), FIT TEST (1 ano) e ASO (1 ano). **Resgate em Altura - Líder** (2 anos) é opcional: a linha já aparece na ficha, logo depois dos obrigatórios, marcada "Opcional" (não conta como pendência e pode ficar em branco). A lista de cursos desse setor tem só esses cursos.

**Avisos por e-mail** (Sua conta > Avisos por e-mail; só Acesso total)
- Toda **segunda-feira às 10h** (horário de Brasília), cada destinatário recebe o **resumo semanal** com os cursos, ASO e Norueguês dos setores que acompanha que **já venceram** (até serem renovados) ou **vencem nos próximos 90 dias**, a mesma janela do Painel. De terça a sexta, só sai e-mail quando algo **vence no dia**: um alerta "⚠️ VENCE HOJE" no assunto, com faixa vermelha no topo. Na **sexta**, o alerta junta o que vence no sábado e no domingo ("⚠️ VENCEM HOJE E NO FIM DE SEMANA"); no fim de semana não sai e-mail. Na segunda, o que vence no dia vem destacado em vermelho dentro do resumo. O "Enviar teste para mim" manda o resumo com os dados de hoje, de todos os setores. Se o envio automático falhar, o botão **"Enviar resumo agora para todos"** (pede confirmação) manda na hora o resumo para todos os destinatários; fica nos últimos envios como "Enviado pelo botão" e na auditoria, e quem recebeu não recebe de novo o automático do dia.
- Destinatários por setor (Ambiental, Administrativo, Manutenção Offshore, QC, HSE, Geólogos de Poço) e um grupo **Todos os setores**; só e-mails @toveri.com.br. A tela mostra a prévia do dia, envia um teste para quem está usando e lista os últimos envios.
- Envio pelo Microsoft 365, da caixa configurada (`Toveri__AvisosEmailRemetente`), com permissão só nela (sem senha guardada). Sem remetente configurado, nada é enviado.

**Comunicados** (menu lateral; só Acesso total)
- Cadastro dos **avisos** e **aniversários** que aparecem na área de Avisos do **Portal TOVERI**. Aviso: título, texto, categoria, fixar no topo, data e hora de publicação (em branco = agora) e data em que sai do ar (em branco = fica até ser excluído). Aniversário: nome, setor, data e se repete todo ano; título e mensagem são opcionais (há um texto padrão de parabéns).
- Cada cartão mostra a situação (No ar, Agendado, Expirado; nos aniversários Hoje, Agendado, Já passou), quem cadastrou e quem editou por último. Os que já saíram do ar ficam escondidos, com a opção de mostrá-los.
- **Quem deu ciência:** cada pessoa confirma a leitura no portal, com o próprio login Microsoft; a tela lista nome, e-mail, data e hora de cada confirmação, com **Imprimir / PDF**. Só dá para confirmar um aviso que está no ar, uma vez por pessoa. Aniversários não pedem ciência.
- O portal lê pela rota `/api/portal/comunicados`, que aceita o token Microsoft do portal (o servidor confere a pessoa no Microsoft Graph e só aceita contas da TOVERI, sem convidados) e só responde aos endereços em `Toveri__PortalOrigens`. Cadastros, edições, exclusões e ciências ficam na auditoria.

**Projetos**
- Cadastro de projetos: nome, setor, situação (ativo ou encerrado) e observações. Só o Acesso total remove um projeto, e remover não altera os cadastros dos colaboradores (quem estava nele só passa a aparecer sem projeto); encerrar tira o projeto do Painel sem apagá-lo.
- Cada colaborador é ligado ao seu projeto na ficha (**Dados pessoais > Projeto**, logo abaixo do Setor). A lista só mostra os projetos ativos do setor do colaborador; trocar o setor tira o projeto. Setores novos já aparecem na lista de setores do projeto.
- Para cada projeto: quantos estão a bordo hoje e quem está a bordo, em translado ou stand-by, de folga e de férias.

**Folha de Ponto e Timesheet**
- Já estão no menu lateral, com a mensagem **EM CONSTRUÇÃO**; serão desenvolvidas nas próximas etapas.

**SharePoint**
- A ficha (`Cadastro.txt`) e os anexos de cada colaborador são copiados para `RH - Administrativo/API - Gestão de Pessoas/<Setor>/<Nome>` (ex.: `Ambiental/<Nome>`). A pasta de cada setor é criada sozinha no primeiro envio; quem ainda não tem setor fica em `Sem setor`.
- Quando o colaborador muda de setor, a pasta dele é **movida** inteira para a do setor novo. As pastas criadas antes da separação por setor (direto na raiz) são movidas para a pasta do setor de cada um na primeira rodada depois da publicação.
- A cópia usa a identidade gerenciada do Azure com permissão só nesse site (sem senha guardada), tenta de novo a cada minuto se falhar e nunca apaga nada no SharePoint.

## Regras de escala

Detalhes em [docs/regras-de-negocio.md](docs/regras-de-negocio.md).

**Em uso nas telas:**
- Escala 42x42 com **translado**: cada ciclo é translado de ida → 42 dias a bordo → translado de volta → 42 dias de folga. O dia do embarque conta como dia 1 a bordo.
- **Translado de ida**: por padrão, o dia anterior ao embarque. **Translado de volta**: por padrão, no próprio último dia a bordo; se for no dia seguinte, o RH ajusta a data. O translado conta como **dia trabalhado** e **não gera folga**.
- **Stand-by**: dias em terra entre o translado de ida e o embarque, quando o colaborador já viajou mas ainda não subiu a bordo. Contam como **dia trabalhado**, **não geram folga** e **não contam como dobra** (ver docs/regras-de-negocio.md).
- Folga de 1 dia para cada dia a bordo, inclusive nos dias de dobra; começa no dia seguinte ao translado de volta.
- **Nenhum embarque é criado sozinho** (desde 29/12/2026): depois da folga o colaborador fica **Aguardando embarque** até alguém com acesso de edição registrar o próximo. Se o próximo já estiver registrado, aparece "Aguardando embarque · embarca em dd/mm".
- Embarques antigos, sem translado gravado, usam o padrão.
- **Folga não gozada** (desde 29/12/2026): quando um embarque é registrado durante a folga do anterior (convocação antecipada), o que sobrou da folga vira saldo a compensar. Registrar embarque avisa antes de salvar; a ficha (aba Embarques) mostra a origem, o saldo e as compensações. Quem edita registra a compensação (início e dias) num período Aguardando embarque; nesses dias o colaborador aparece como **Folga compensatória** (conta como "De folga hoje" no Painel). Só Acesso total apaga uma compensação.
- Registro, correção e dobra são recusados quando o embarque (do translado de ida ao fim da folga) cairia sobre outro embarque registrado ou sobre uma folga compensatória.

**Admissão e ASO (nas telas desde 29/12/2026):**
- A ficha tem **Data de admissão** e a marca **Em pré-admissão** (cadastrado, mas ainda não contratado; antes chamada "standby"). Uma exclui a outra: informar a data tira a pré-admissão.
- O **ASO é obrigatório em todos os setores**, mas só depois da admissão: em pré-admissão ele não vira pendência na ficha nem na lista de Colaboradores, e um ASO já cadastrado não entra nos cartões de ASO do Painel (os e-mails de vencimento continuam incluindo).
- Ficha nova: é preciso informar a data de admissão ou marcar "Em pré-admissão" para salvar. Quem já estava cadastrado antes (sem nenhum dos dois) conta como **admitido**; a data é preenchida aos poucos.
- Na lista de Colaboradores, quem está em pré-admissão tem a etiqueta **Pré-admissão**.

**Já implementada no back end, ainda não ligada às telas** (respostas do RH):
- Regras com data de início de vigência, para mudanças não alterarem o histórico (nas telas, a folga é sempre 1 para 1 e os dias a bordo vêm do cadastro).

## Acesso

Dois perfis:

| Perfil | O que pode |
|---|---|
| **Acesso total** | Tudo, inclusive excluir colaborador, barco, curso e anexo. |
| **Edição, sem exclusão** | Cadastra e edita tudo (fichas, cursos, embarques, dobras, barcos, anexos; trocar o arquivo de um campo vale), mas **nunca exclui nenhum dado**. Os botões de remover ficam ocultos e o servidor recusa a exclusão mesmo que ela chegue por outro caminho. |

**Correção de embarques** é uma permissão à parte, de uma lista própria (`Toveri__CorrecaoEmbarques`, hoje só o Admin RH): só quem está nela corrige ou apaga embarques já registrados (Dobra, lápis e lixeira na aba Embarques da ficha), qualquer que seja o perfil. Todos continuam registrando embarques novos e lançando dobra pela tela Equipe hoje.

O perfil aparece em "Sua conta" (clique no avatar). Cada exclusão recusada e cada correção de embarque ficam na auditoria (quem, quando, antes e depois). Os e-mails liberados ficam em `Toveri__Acesso`, os de Acesso total em `Toveri__AdminRH` (os demais liberados têm Edição, sem exclusão) e os que corrigem embarques em `Toveri__CorrecaoEmbarques`. Para liberar alguém, veja [infra/README.md](infra/README.md).

## Publicar

```
pwsh -File infra\publicar.ps1
```

Compila e testa telas e back end e envia para o App Service. Requer Node.js, .NET SDK 10 e `az login` no locatário da TOVERI. Detalhes em [infra/README.md](infra/README.md).

## Próximos passos

- **Banco de dados:** trocar o SQLite atual pelo Azure SQL Database (o modelo com Entity Framework já está no back end).
- **Regras do RH nas telas:** regra da escala com data de início de vigência, para o RH ajustar sem alterar o histórico. Translado, stand-by, Aguardando embarque, folga não gozada e admissão/ASO já estão nas telas.
- **Infraestrutura como código:** recursos do Azure descritos em Bicep, com Key Vault e Application Insights.
- **Avisos por e-mail:** em produção desde 29/12/2026; falta incluir a validade de CNH e passaporte.
- **Comunicados:** ao publicar, criar `Toveri__PortalOrigens` com o endereço do Portal TOVERI, para o portal poder ler os avisos e registrar as ciências.
- **Folha de Ponto e Timesheet:** definir com o RH o que cada tela vai controlar e desenvolver (hoje mostram "EM CONSTRUÇÃO").
- **LGPD:** ASO e vacinação tratados como dados sensíveis.

## Protótipo e servidor de referência

O `index.html` na raiz é o protótipo original: abre direto no navegador, sem login, e guarda os dados só no navegador de quem usa. Use somente dados fictícios nele.

A pasta `referencia/servidor-python/` guarda o primeiro servidor do protótipo (Python, FastAPI e SQLite). Ele serve de especificação para a versão em .NET e **não é publicado no Azure**.
