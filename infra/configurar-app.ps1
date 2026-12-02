<#
.SYNOPSIS
  Aplica no App Service as listas de acesso e a configuração dos avisos por e-mail.

.DESCRIPTION
  Grava as App Settings (substitui o valor atual de cada uma):
    Toveri__Acesso              e-mails liberados (todos os perfis)
    Toveri__AdminRH             e-mails com Acesso total (os demais liberados têm Edição, sem exclusão)
    Toveri__CorrecaoEmbarques   e-mails que corrigem ou apagam embarques já registrados
    Toveri__AvisosEmailRemetente  caixa que envia os avisos (opcional; vazio = avisos desligados)
    Toveri__EnderecoSistema     link do sistema no e-mail
  e liga o Always On (sem ele o app "dorme" e o aviso diário não sai).
  Os e-mails vêm por parâmetro: não ficam guardados no repositório.

  Rode DEPOIS do infra\publicar.ps1 terminar (mudar App Settings reinicia o app; no meio da publicação,
  o site pode não subir). Requer Azure CLI logado no locatário da TOVERI.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File infra\configurar-app.ps1 `
    -Acesso "a@toveri.com.br;b@toveri.com.br" -AcessoTotal "a@toveri.com.br" -CorrecaoEmbarques "a@toveri.com.br" `
    -Remetente "administrativo@toveri.com.br"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string] $Acesso,
    [Parameter(Mandatory = $true)][string] $AcessoTotal,
    [Parameter(Mandatory = $true)][string] $CorrecaoEmbarques,
    [string] $Remetente = '',
    [string] $App = 'toveri-gestao-pessoas',
    [string] $Grupo = 'rg-toveri-portal-prod'
)
$ErrorActionPreference = 'Stop'

function Lista([string] $s) { @($s -split '[;,\s]+' | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ } | Select-Object -Unique) }

# Nomes diferentes dos parâmetros: o PowerShell não diferencia maiúsculas ($acesso seria o próprio [string] $Acesso).
$liberados = Lista $Acesso
$total = Lista $AcessoTotal
$corrige = Lista $CorrecaoEmbarques
$fora = @(($total + $corrige) | Where-Object { $liberados -notcontains $_ } | Select-Object -Unique)
if ($fora.Count) { throw "Estes e-mails precisam estar também em -Acesso: $($fora -join ', ')" }

$conta = az account show --query user.name -o tsv
if (-not $conta) { throw 'Faça login no Azure: az login --tenant 874641cf-fce4-4923-b71f-a1d725541626' }
Write-Host "Azure: $conta"
Write-Host "Liberados: $($liberados.Count) | Acesso total: $($total.Count) | Corrigem embarques: $($corrige.Count)"

$config = @(
    "Toveri__Acesso=$($liberados -join ';')",
    "Toveri__AdminRH=$($total -join ';')",
    "Toveri__CorrecaoEmbarques=$($corrige -join ';')",
    "Toveri__EnderecoSistema=https://$App.azurewebsites.net"
)
if ($Remetente) { $config += "Toveri__AvisosEmailRemetente=$($Remetente.Trim().ToLowerInvariant())" }

az webapp config appsettings set -g $Grupo -n $App --settings @config -o none
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível gravar as App Settings.' }
az webapp config set -g $Grupo -n $App --always-on true -o none
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível ligar o Always On.' }

Write-Host "Pronto. O app reinicia sozinho (1 a 2 minutos)." -ForegroundColor Green
if (-not $Remetente) { Write-Host 'Avisos por e-mail: remetente não informado, envio continua desligado.' }
