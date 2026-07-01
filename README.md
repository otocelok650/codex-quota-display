# Codex Quota Monitor

A small Windows desktop floating widget for monitoring Codex quota usage.

一个用于监控 Codex 额度使用情况的 Windows 桌面悬浮窗小工具。

## Features

功能：

- Reads local Codex session logs and extracts `rate_limits`
- 自动读取本机 Codex 会话日志，并提取 `rate_limits`

- Shows remaining quota percentage, for example `72%`
- 显示剩余额度百分比，例如 `72%`

- Shows time until the next quota reset, for example `3:42`
- 显示距离下次额度刷新的剩余时间，例如 `3:42`

- Uses a small round always-on-top floating window
- 使用小型圆形悬浮窗，并始终置顶

- No title bar
- 没有标题栏

- Right-click the floating window to show `Close`
- 右键点击悬浮窗会显示 `Close`

- Left-click `Close` to exit the floating window
- 左键点击 `Close` 关闭悬浮窗

- Left-drag the floating window to move it
- 按住鼠标左键拖动悬浮窗可以移动位置

## Start

启动：

Double-click:

双击：

```text
start-server.bat
```

This starts the local background server and opens the desktop floating window.

它会启动本地后台服务，并打开桌面悬浮窗。

## Web View

网页查看：

The same data is also available in a browser:

同样的数据也可以在浏览器中查看：

```text
http://127.0.0.1:4141
```

The web page only shows:

网页只显示：

- remaining quota
- 剩余额度

- next reset countdown
- 下次刷新倒计时

## Stop

停止：

To close the floating window, right-click the window and choose `Close`.

关闭悬浮窗：右键点击悬浮窗，然后选择 `Close`。

To stop the background server, double-click:

关闭后台服务：双击：

```text
stop-background-server.bat
```

## How It Works

工作原理：

The program reads local Codex JSONL session files and looks for:

程序会读取本机 Codex JSONL 会话文件，并查找：

```text
token_count.rate_limits.primary.used_percent
```

The remaining quota is calculated as:

剩余额度的计算方式是：

```text
100 - used_percent
```

Important: this is a remaining percentage, not an exact number of remaining messages.

注意：这里显示的是剩余百分比，不是精确的剩余消息条数。

## Files

文件说明：

- `server.js`: local HTTP server and Codex rate-limit reader
- `server.js`：本地 HTTP 服务和 Codex 额度读取逻辑

- `floating-window.ps1`: round Windows floating widget
- `floating-window.ps1`：Windows 圆形悬浮窗

- `public/`: minimal web UI
- `public/`：极简网页界面

- `start-server.bat`: one-click start for server and floating widget
- `start-server.bat`：一键启动后台服务和悬浮窗

- `stop-background-server.bat`: stop the background server
- `stop-background-server.bat`：关闭后台服务
