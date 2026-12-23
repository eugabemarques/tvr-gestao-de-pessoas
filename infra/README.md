# Infraestrutura

Tudo roda no locatário Microsoft 365 da **TOVERI**.

## Liberação no Microsoft 365 (`entra/`)

`entra/configurar-microsoft365.ps1` faz, de forma automática, a liberação do sistema no Entra ID e no SharePoint:

1. Registra a API e as telas (Web) no Entra ID, com os perfis **Admin RH** e **RH** (hoje com as mesmas permissões).
2. Cria os grupos `TOVERI - Admin RH` e `TOVERI - RH` e exige que a pessoa esteja num deles para entrar.
3. Concede à API a permissão `Sites.Selected` do Microsoft Graph, que sozinha não dá acesso a nenhum site.
4. Cria o site privado `TOVERI RH - Testes` e dá à API permissão de gravação só nele.

Precisa de um administrador do Microsoft 365. Rode num PowerShell normal do Windows:

```
powershell -ExecutionPolicy Bypass -File infra\entra\configurar-microsoft365.ps1 -Proprietario <e-mail de quem desenvolve> -AdminRH <e-mails> -RH <e-mails>
```

O script pode ser rodado de novo para incluir pessoas. No fim, ele grava `toveri-microsoft365.json` com os IDs que o sistema usa. Nenhum desses dados é senha.

## Produção atual

| Item | Valor |
|---|---|
| Endereço | https://toveri-gestao-pessoas.azurewebsites.net |
| App Service | `toveri-gestao-pessoas` (Linux, .NET 10), no plano B2 existente `asp-toveri-portal-prod`, grupo `rg-toveri-portal-prod`, Brazil South |
| Telas | React (`frontend/`), compiladas dentro da API (`wwwroot`) |
| Dados | SQLite em `/home/dados` (persistente) + arquivos em `/home/dados/arquivos` |
| Login | "Entrar com Microsoft", aplicativo do Entra **TOVERI Gestão de Pessoas - Site** (sem segredo), igual ao Portal de Projetos |

**App Settings** (não são senhas):

| Nome | Para quê |
|---|---|
| `Toveri__EntraClientId` | ID do aplicativo de login no Entra |
| `Toveri__EntraTenantId` | locatário da TOVERI |
| `Toveri__Acesso` | e-mails liberados, separados por `;` |
| `Toveri__AdminRH` | e-mails com **Acesso total**, separados por `;` (precisam estar também em `Toveri__Acesso`): excluem dados. Os demais liberados têm **Edição, sem exclusão**. Vazio = ninguém tem Acesso total |
| `Toveri__CorrecaoEmbarques` | e-mails que **corrigem ou apagam embarques já registrados**, separados por `;` (precisam estar em `Toveri__Acesso`). Vazio = ninguém |
| `Toveri__ClaudeApiKey` | chave da API da Anthropic para a leitura de documentos com IA. Vazio = a tela usa o leitor do navegador |
| `Toveri__ClaudeModelo` | opcional; padrão `claude-haiku-5-5` (o mais barato, frações de centavo por documento) |
| `Toveri__Dados` | `/home/dados` |
| `Toveri__AvisosEmailRemetente` | caixa que envia os avisos de vencimento (ex.: `administrativo@toveri.com.br`). Vazio = avisos desligados (a tela mostra só a prévia). Antes, rode `infra/entra/liberar-avisos-email.ps1` |
| `Toveri__PortalOrigens` | endereço(s) do Portal TOVERI que podem ler os Comunicados e registrar ciência (ex.: `https://portal-toveri.azurewebsites.net`), separados por `;`. Vazio = o portal não consegue ler os avisos |
| `Toveri__AvisosEmailHora` | opcional; hora a partir da qual sai o envio diário, horário de Brasília (padrão 10) |
| `Toveri__AvisosEmailDominio` | opcional; domínio aceito nos destinatários (padrão `toveri.com.br`) |
| `Toveri__EnderecoSistema` | opcional; link "Abrir o Gestão de Pessoas" no e-mail (ex.: `https://toveri-gestao-pessoas.azurewebsites.net`) |

Para liberar alguém, inclua o e-mail em `Toveri__Acesso` (Azure Portal > toveri-gestao-pessoas > Variáveis de ambiente). O app reinicia sozinho. Para dar Acesso total, inclua o e-mail também em `Toveri__AdminRH`; quem fica só em `Toveri__Acesso` tem Edição, sem exclusão.

Para gravar as listas de uma vez (e ligar o Always On, necessário para o aviso diário), depois da publicação:

```
powershell -ExecutionPolicy Bypass -File infra\configurar-app.ps1 -Acesso "<e-mails>" -AcessoTotal "<e-mails>" -CorrecaoEmbarques "<e-mails>" -Remetente administrativo@toveri.com.br
```

Cada lista substitui a anterior; os e-mails vão por parâmetro e não ficam no repositório.

### Publicar

```
pwsh -File infra\publicar.ps1
```

Compila e testa telas e back end, gera o pacote e envia para o App Service. Requer Node.js, .NET SDK 10 e `az login`.
Não mexa nas configurações do app enquanto a publicação roda.

## Azure (definitivo, a fazer)

Recursos descritos em Bicep, na região Brazil South:

- Azure Static Web Apps (telas)
- Azure App Service (API .NET)
- Azure SQL Database (modo serverless)
- Key Vault e Application Insights

Os documentos dos colaboradores ficam no SharePoint da TOVERI, acessados pela API via Microsoft Graph.

## Avisos de vencimento por e-mail

Os e-mails saem pelo Microsoft Graph com a identidade gerenciada do App Service, **só** da caixa remetente (RBAC para aplicativos do Exchange Online; não conceda `Mail.Send` no Entra, que liberaria todas as caixas). Um administrador do Exchange roda uma vez:

```
powershell -ExecutionPolicy Bypass -File infra\entra\liberar-avisos-email.ps1 -Remetente administrativo@toveri.com.br
```

Depois, crie `Toveri__AvisosEmailRemetente` com o mesmo endereço. A liberação pode levar até 2 h para valer; confira com **Enviar teste para mim** na tela Avisos por e-mail. Os destinatários ficam no banco do sistema (tela Avisos por e-mail), não nas App Settings.
