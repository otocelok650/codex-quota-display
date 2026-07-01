# Codex 余量监控

本项目是一个本地网页面板，用来实时显示 Codex 剩余额度和距离下次更新还有多久。

## 启动

```powershell
npm start
```

然后打开：

```text
http://127.0.0.1:4141
```

Windows 下也可以直接运行 `start-server.bat`。

如果想用桌面悬浮窗，运行：

```text
start-quota-monitor.bat
```

悬浮窗右上角关闭即可退出悬浮窗。后台网页服务可用 `stop-background-server.bat` 关闭。

## 填入真实额度

编辑 `data/usage.json`：

```json
{
  "remaining": 42,
  "total": 100,
  "unit": "messages",
  "resetAt": "2026-07-02T08:00:00+08:00",
  "resetHourLocal": 8,
  "note": "当前数据来自手动填写"
}
```

页面会每 5 秒刷新一次文件内容，倒计时每秒刷新一次。

## 当前限制

我检查了本机 `.codex` 状态文件和日志，当前没有发现 Codex Desktop 公开缓存的“真实剩余额度”字段。因此程序先提供可实时刷新的本地数据源，并附带本机 Codex 会话统计作为参考。以后如果 Codex 暴露 quota 接口或本地字段，只需要在 `server.js` 的 `readUsageFile()` 附近接入即可。
