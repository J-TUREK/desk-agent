# Can an app on this PC hear Outlook and Teams notifications?
#
# Reads only. It installs nothing, changes no settings, saves nothing and sends nothing anywhere.
# It prints app names and counts, never who a message is from or what it says.
# Windows may ask whether to allow access to notifications. That is the thing being tested.
#
# Run it in "Windows PowerShell" (the blue one that comes with Windows), not PowerShell 7:
# copy everything here, paste it into the window and press Enter.

& {
    function Say($name, $value) { Write-Host ("{0,-34} {1}" -f $name, $value) }
    function Setting($path, $name) {
        try { (Get-ItemProperty -LiteralPath $path -Name $name -ErrorAction Stop).$name } catch { $null }
    }

    Write-Host ""
    Write-Host "--- This PC ---"
    Say "Windows build" (Setting "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion" "CurrentBuild")
    Say "PowerShell" $PSVersionTable.PSVersion
    Say "PowerShell mode" $ExecutionContext.SessionState.LanguageMode

    Write-Host ""
    Write-Host "--- Company policy ---"
    $listen = Setting "HKLM:\SOFTWARE\Policies\Microsoft\Windows\AppPrivacy" "LetAppsAccessNotifications"
    $listenText = "not set"
    if ($listen -eq 0) { $listenText = "you decide" }
    if ($listen -eq 1) { $listenText = "always allowed" }
    if ($listen -eq 2) { $listenText = "BLOCKED" }
    Say "Apps reading notifications" $listenText

    $install = Setting "HKLM:\SOFTWARE\Policies\Microsoft\Windows\Appx" "AllowAllTrustedApps"
    $installText = "not set"
    if ($install -eq 0) { $installText = "BLOCKED" }
    if ($install -eq 1) { $installText = "allowed" }
    Say "Signed apps from outside the Store" $installText

    Write-Host ""
    Write-Host "--- Outlook and Teams in Windows' notification settings ---"
    $known = @(Get-ChildItem "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Notifications\Settings" -ErrorAction SilentlyContinue |
        Where-Object { $_.PSChildName -match "outlook|teams" })
    if ($known.Count -eq 0) { Write-Host "Neither is listed." }
    foreach ($app in $known) {
        $state = "on"
        if ((Setting $app.PSPath "Enabled") -eq 0) { $state = "OFF" }
        Say $app.PSChildName $state
    }

    Write-Host ""
    Write-Host "--- Reading notifications ---"
    if ($PSVersionTable.PSVersion.Major -ne 5) {
        Write-Host "Stopped: open Windows PowerShell instead. This version can't ask Windows about notifications."
        return
    }
    if ("$($ExecutionContext.SessionState.LanguageMode)" -ne "FullLanguage") {
        Write-Host "Stopped: company policy limits PowerShell here, so this part can't be tested this way."
        Write-Host "It doesn't mean an app would be blocked."
        return
    }

    try {
        Add-Type -AssemblyName System.Runtime.WindowsRuntime -ErrorAction Stop
        $null = [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications.Management, ContentType = WindowsRuntime]
        $null = [Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]

        # Windows answers these questions later, so wait for each one, but never more than 30 seconds.
        $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and
            $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
        } | Select-Object -First 1
        function WaitFor($question, $type) {
            $task = $asTask.MakeGenericMethod($type).Invoke($null, @($question))
            if (-not $task.Wait(30000)) { throw "Windows didn't answer within 30 seconds." }
            # The comma keeps an empty list from turning into nothing.
            return , $task.Result
        }

        $listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
        $access = $listener.GetAccessStatus()
        if ("$access" -eq "Unspecified") {
            $access = WaitFor ($listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])
        }
        Say "Access" $access
        if ("$access" -ne "Allowed") { return }

        $listType = [System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]]
        $all = WaitFor ($listener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) $listType
        $names = @(foreach ($one in $all) {
            $name = $null
            try { $name = $one.AppInfo.DisplayInfo.DisplayName } catch { }
            if ($name) { $name } else { "(app with no name)" }
        })
        Say "Notifications waiting" $names.Count
        $names | Group-Object | Sort-Object Count -Descending | ForEach-Object { Say "  $($_.Name)" $_.Count }
    }
    catch {
        Write-Host "It didn't work. Windows said:"
        Write-Host $_.Exception.GetBaseException().Message
    }
}
