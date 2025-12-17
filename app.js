const express = require("express");
const app = express();
const port = process.env.PORT || 3000;
const exec = require("child_process").exec;
const { createProxyMiddleware } = require("http-proxy-middleware");
const fetch = require("node-fetch");
const fs = require("fs");
const render_app_url = "https://" + process.env.RENDER_EXTERNAL_HOSTNAME;

// 1. 诊断接口
app.get("/check", (req, res) => {
  let logContent = "暂无日志";
  if (fs.existsSync("error.log")) {
    logContent = fs.readFileSync("error.log", "utf8");
  }
  exec("ps -ef", (err, stdout) => {
    res.type("text/plain").send(`--- 进程列表 ---\n${stdout}\n\n--- 内核实时日志 ---\n${logContent}`);
  });
});

app.get("/", (req, res) => { res.send("System is Healthy."); });

// 2. 核心代理转发
app.use(
  "/",
  createProxyMiddleware({
    target: "http://127.0.0.1:8080/",
    changeOrigin: true,
    ws: true,
    onError: (err, req, res) => {
      if (res && typeof res.writeHead === 'function') {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Core starting...");
      } else if (res && res.destroy) {
        res.destroy();
      }
    },
  })
);

// 3. 启动逻辑
function startWeb() {
  // 先授权再启动
  const setupCMD = "chmod +x ./web.js && ./web.js -c ./config.json > error.log 2>&1 &";
  exec(setupCMD, (err) => {
    if (err) console.log("启动报错: " + err);
  });
}

// 4. 保活系统
function keepalive() {
  fetch(render_app_url).catch(() => {});
  exec("ps -ef", (err, stdout) => {
    if (!stdout.includes("./web.js -c ./config.json")) {
      startWeb();
    }
  });
}

app.listen(port, () => {
  console.log(`端口: ${port}`);
  startWeb();
  setInterval(keepalive, 30 * 1000);
});
