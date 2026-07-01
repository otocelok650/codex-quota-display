Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class NativeWindowMove {
    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();
    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);
}
"@

$CreatedNew = $false
$Mutex = New-Object System.Threading.Mutex($true, "Global\CodexQuotaFloatingWindow", [ref]$CreatedNew)
if (-not $CreatedNew) {
    return
}

function Read-Status {
    try {
        return Invoke-RestMethod -Uri "http://127.0.0.1:4141/api/status" -TimeoutSec 2
    } catch {
        return $null
    }
}

function Format-RemainingTime([datetime]$ResetAt) {
    $span = $ResetAt - (Get-Date)
    if ($span.TotalSeconds -lt 0) {
        return "0:00"
    }
    $hours = [math]::Floor($span.TotalHours)
    return "{0}:{1:00}" -f $hours, $span.Minutes
}

$Form = New-Object System.Windows.Forms.Form
$Form.Text = "Codex Quota"
$Form.TopMost = $true
$Form.ShowInTaskbar = $false
$Form.FormBorderStyle = "None"
$Form.StartPosition = "Manual"
$Form.Size = New-Object System.Drawing.Size(92, 92)
$Form.Location = New-Object System.Drawing.Point(([System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Width - 170), 40)
$Form.BackColor = [System.Drawing.Color]::FromArgb(18, 32, 24)
$Form.ForeColor = [System.Drawing.Color]::White

$CloseMenu = New-Object System.Windows.Forms.ContextMenuStrip
$CloseItem = New-Object System.Windows.Forms.ToolStripMenuItem
$CloseItem.Text = "Close"
$CloseItem.Add_Click({ $Form.Close() })
[void]$CloseMenu.Items.Add($CloseItem)
$Form.ContextMenuStrip = $CloseMenu

function Enable-Drag([System.Windows.Forms.Control]$Control) {
    $Control.Add_MouseDown({
        param($Sender, $Event)
        if ($Event.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
            [NativeWindowMove]::ReleaseCapture() | Out-Null
            [NativeWindowMove]::SendMessage($Form.Handle, 0xA1, 0x2, 0) | Out-Null
        }
    })
}

Enable-Drag $Form

$Quota = New-Object System.Windows.Forms.Label
$Quota.Text = "--"
$Quota.AutoSize = $false
$Quota.Location = New-Object System.Drawing.Point(10, 8)
$Quota.Font = New-Object System.Drawing.Font("Segoe UI", 13, [System.Drawing.FontStyle]::Bold)
$Quota.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$Form.Controls.Add($Quota)
Enable-Drag $Quota

$Reset = New-Object System.Windows.Forms.Label
$Reset.Text = "--:--"
$Reset.AutoSize = $false
$Reset.Location = New-Object System.Drawing.Point(10, 58)
$Reset.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Regular)
$Reset.ForeColor = [System.Drawing.Color]::FromArgb(210, 220, 216)
$Reset.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$Form.Controls.Add($Reset)
Enable-Drag $Reset

function Fit-WindowToText {
    $quotaSize = [System.Windows.Forms.TextRenderer]::MeasureText($Quota.Text, $Quota.Font)
    $resetSize = [System.Windows.Forms.TextRenderer]::MeasureText($Reset.Text, $Reset.Font)
    $contentWidth = [Math]::Max($quotaSize.Width, $resetSize.Width)
    $contentHeight = $quotaSize.Height + $resetSize.Height + 4
    $diameter = [Math]::Max(74, [Math]::Max($contentWidth + 24, $contentHeight + 24))

    $oldRight = $Form.Right
    $Form.ClientSize = New-Object System.Drawing.Size($diameter, $diameter)
    $Form.Left = $oldRight - $Form.Width

    $quotaTop = [Math]::Max(8, [Math]::Floor(($diameter - $contentHeight) / 2) - 1)
    $resetTop = $quotaTop + $quotaSize.Height + 1
    $Quota.SetBounds(8, $quotaTop, $diameter - 16, $quotaSize.Height)
    $Reset.SetBounds(8, $resetTop, $diameter - 16, $resetSize.Height)

    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddEllipse(0, 0, $diameter, $diameter)
    if ($Form.Region) {
        $Form.Region.Dispose()
    }
    $Form.Region = New-Object System.Drawing.Region($path)
    $path.Dispose()
}

function Update-Window {
    $status = Read-Status
    if ($status -and $status.quota -and $null -ne $status.quota.remaining) {
        if ($status.quota.unit -eq "%") {
            $Quota.Text = "$($status.quota.remaining)%"
        } else {
            $Quota.Text = [string]$status.quota.remaining
        }
    } else {
        $Quota.Text = "--"
    }

    try {
        $resetAt = [datetime]$status.quota.resetAt
        $Reset.Text = Format-RemainingTime $resetAt
    } catch {
        $Reset.Text = "--:--"
    }
    Fit-WindowToText
}

$Timer = New-Object System.Windows.Forms.Timer
$Timer.Interval = 1000
$Timer.Add_Tick({ Update-Window })
$Timer.Start()

Update-Window
try {
    [void]$Form.ShowDialog()
} finally {
    $Timer.Stop()
    $Mutex.ReleaseMutex()
    $Mutex.Dispose()
}
