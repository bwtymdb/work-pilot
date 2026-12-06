param(
  [Parameter(Mandatory = $true)][string]$Title
)

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

function Invoke-UiElement([System.Windows.Automation.AutomationElement]$Element) {
  $current = $Element
  for ($i = 0; $i -lt 6 -and $current; $i++) {
    try {
      $pattern = $current.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
      $pattern.Invoke()
      return $true
    } catch {}
    try {
      $pattern = $current.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
      $pattern.Select()
      return $true
    } catch {}
    try {
      $pattern = $current.GetCurrentPattern([System.Windows.Automation.LegacyIAccessiblePattern]::Pattern)
      $pattern.DoDefaultAction()
      return $true
    } catch {}
    $current = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($current)
  }
  return $false
}

$window = $null
for ($attempt = 0; $attempt -lt 20 -and -not $window; $attempt++) {
  $process = Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($process) {
    $condition = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ProcessIdProperty,
      $process.Id
    )
    $window = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst(
      [System.Windows.Automation.TreeScope]::Children,
      $condition
    )
  }
  if (-not $window) { Start-Sleep -Milliseconds 500 }
}
if (-not $window) {
  Write-Error 'Antigravity desktop window is not ready.'
  exit 1
}

$titleCondition = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::NameProperty,
  $Title
)
$matches = @()
for ($attempt = 0; $attempt -lt 20 -and $matches.Count -eq 0; $attempt++) {
  $matches = @($window.FindAll(
    [System.Windows.Automation.TreeScope]::Descendants,
    $titleCondition
  ) | Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Hyperlink })
  if ($matches.Count -eq 0) { Start-Sleep -Milliseconds 500 }
}
if ($matches.Count -eq 0) {
  Write-Error "No exact Antigravity conversation title match: $Title"
  exit 1
}
if ($matches.Count -ne 1) {
  Write-Error "Antigravity conversation title is ambiguous: $Title"
  exit 1
}
if (Invoke-UiElement $matches[0]) {
  Write-Output 'selected'
  exit 0
}

Write-Error "Antigravity conversation could not be opened: $Title"
exit 1
