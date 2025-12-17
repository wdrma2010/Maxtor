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
  let logContent = "暂无内核日志，请检查 src.tar.gz 是否在根目录";
  if (fs.existsSync("error.log")) {
    logContent = fs.readFileSync("error.log", "utf8");
  }
  exec("ps -ef", (err, stdout) => {
    res.type("text/plain").send(`--- 进程列表 ---\n${stdout}\n\n--- 内核实时日志 ---\n${logContent}`);
  });
});

app.get("/", (req, res) => { res.send("System Secure & Running"); });

// 2. 代理转发
app.use(
  "/",
  createProxyMiddleware({
    target: "http://127.0.0.1:8080/",
    changeOrigin: true,
    ws: true,
    onError: (err, req, res) => {
      if (res && typeof res.writeHead === 'function') {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("Core process is initializing, please wait...");
      }
    },
  })
);

// 3. 强化版启动逻辑
function startWeb() {
  // 步骤：1. 检查压缩包 -> 2. 解压 -> 3. 赋权 -> 4. 启动
  if (!fs.existsSync("src.tar.gz")) {
    console.error("致命错误: 根目录未找到 src.tar.gz");
    return;
  }

  const setupCMD = "tar -zxvf src.tar.gz && chmod +x ./web.js && ./web.js -c ./config.json > error.log 2>&1 &";
  
  exec(setupCMD, (err) => {
    if (err) console.log("启动指令执行失败: " + err);
  });
}

// 4. 保活
function keepalive() {
  fetch(render_app_url).catch(() => {});
  exec("ps -ef", (err, stdout) => {
    if (!stdout.includes("./web.js -c ./config.json")) {
      console.log("内核未运行，正在重新解压并启动...");
      startWeb();
    }
  });
}

app.listen(port, () => {
  console.log(`Listening on port ${port}`);
  startWeb();
  setInterval(keepalive, 30 * 1000);
});
