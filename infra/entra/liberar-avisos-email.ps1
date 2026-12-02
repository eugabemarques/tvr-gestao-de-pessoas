<#
  Libera o TOVERI - Gestao de Pessoas para enviar os avisos de vencimento por e-mail
  SOMENTE a partir de uma caixa (ex.: administrativo@toveri.com.br).

  Como funciona (RBAC para aplicativos do Exchange Online):
    - a identidade gerenciada do App Service recebe o papel "Application Mail.Send"
      com escopo limitado a UMA caixa. Ela nao consegue enviar por nenhuma outra.
    - nada de senha ou segredo: o sistema usa a propria identidade do Azure.
    - NAO conceda Mail.Send no Entra ID (isso liberaria todas as caixas da empresa).

  Quem roda: um administrador do Exchange / Microsoft 365 da TOVERI.
  Requisitos: Azure CLI logado no locatario da TOVERI e o modulo ExchangeOnlineManagement
              (Install-Module ExchangeOnlineManagement -Scope CurrentUser).

  Uso:
    powershell -ExecutionPolicy Bypass -File infra\entra\liberar-avisos-email.ps1 -Remetente administrativo@toveri.com.br

  Depois, no App Service (Variaveis de ambiente):
    Toveri__AvisosEmailRemetente = administrativo@toveri.com.br
#>
param(
  [Parameter(Mandatory = $true)][string]$Remetente,
  [string]$Grupo = "rg-toveri-portal-prod",
  [string]$App = "toveri-gestao-pessoas",
  [string]$Tenant = "874641cf-fce4-4923-b71f-a1d725541626"
)
$ErrorActionPreference = "Stop"

Write-Host "1/4 Identidade gerenciada do App Service..."
$principalId = (az webapp identity show -g $Grupo -n $App --query principalId -o tsv)
if (-not $principalId) { throw "O App Service $App nao tem identidade gerenciada ligada." }
$appId = (az ad sp show --id $principalId --query appId -o tsv)
Write-Host "   ObjectId: $principalId  AppId: $appId"

Write-Host "2/4 Conectando ao Exchange Online (entre com a conta de administrador)..."
Import-Module ExchangeOnlineManagement
Connect-ExchangeOnline -Organization $Tenant -ShowBanner:$false

$nomeSp = "TOVERI Gestao de Pessoas (avisos por e-mail)"
$escopo = "TOVERI Gestao de Pessoas - remetente dos avisos"

Write-Host "3/4 Registrando o aplicativo no Exchange e limitando a caixa $Remetente..."
if (-not (Get-ServicePrincipal -Identity $appId -ErrorAction SilentlyContinue)) {
  New-ServicePrincipal -AppId $appId -ObjectId $principalId -DisplayName $nomeSp | Out-Null
}
if (Get-ManagementScope -Identity $escopo -ErrorAction SilentlyContinue) {
  Set-ManagementScope -Identity $escopo -RecipientRestrictionFilter "PrimarySmtpAddress -eq '$Remetente'"
} else {
  New-ManagementScope -Name $escopo -RecipientRestrictionFilter "PrimarySmtpAddress -eq '$Remetente'" | Out-Null
}
$ja = Get-ManagementRoleAssignment -RoleAssignee $appId -Role "Application Mail.Send" -ErrorAction SilentlyContinue
if (-not $ja) {
  New-ManagementRoleAssignment -App $appId -Role "Application Mail.Send" -CustomResourceScope $escopo | Out-Null
}

Write-Host "4/4 Conferindo..."
Test-ServicePrincipalAuthorization -Identity $appId -Resource $Remetente | Format-Table RoleName, InScope -AutoSize
Disconnect-ExchangeOnline -Confirm:$false

Write-Host ""
Write-Host "Pronto. A liberacao pode levar de 30 min a 2 h para valer."
Write-Host "Falta so criar no App Service a variavel Toveri__AvisosEmailRemetente = $Remetente"
