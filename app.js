const express = require("express");
const app = express();
const port = process.env.PORT || 3000;
const exec = require("child_process").exec;
const { createProxyMiddleware } = require("http-proxy-middleware");
const request = require("request");
const fs = require("fs");
const render_app_url = "https://" + process.env.RENDER_EXTERNAL_HOSTNAME;

// 1. 状态诊断接口：如果还是 -1，请访问 /check 查看真实报错
app.get("/check", (req, res) => {
  let logContent = "尚无内核日志";
  if (fs.existsSync("error.log")) {
    logContent = fs.readFileSync("error.log", "utf8");
  }
  exec("ps -ef", (err, stdout) => {
    res.type("text/plain").send(`--- 进程状态 ---\n${stdout}\n\n--- 内核错误日志 ---\n${logContent}`);
  });
});

app.get("/", (req, res) => {
  res.send("Server is running");
});

// 2. 核心代理转发：修复了报错导致崩溃的 Bug
app.use(
  "/",
  createProxyMiddleware({
    target: "http://127.0.0.1:8080/",
    changeOrigin: true,
    ws: true,
    onError: (err, req, res) => {
      if (res && typeof res.writeHead === 'function') {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("内核未就绪，正在尝试启动中...");
      } else if (res && res.destroy) {
        res.destroy();
      }
    },
  })
);

// 3. 强化版启动逻辑：解压 -> 授权 -> 启动 -> 记录日志
function startWeb() {
  // 核心逻辑：先解压 src.tar.gz 确保得到最新的 web.js，然后授权
  const setupCMD = "tar -zxvf src.tar.gz && chmod +x ./web.js";
  
  exec(setupCMD, (err) => {
    if (err) {
      console.log("环境准备失败: " + err);
    } else {
      console.log("环境就绪，正在启动内核...");
      // 启动并将所有报错信息重定向到 error.log
      const startCMD = "./web.js -c ./config.json > error.log 2>&1 &";
      exec(startCMD);
    }
  });
}

// 4. 保活与自动重启
function keepalive() {
  // 自身访问，防止 Render 休眠
  request(render_app_url, (error) => {
    if (!error) console.log("自身保活成功");
  });

  // 检查内核是否在线
  exec("ps -ef", (err, stdout) => {
    if (!stdout.includes("./web.js -c ./config.json")) {
      console.log("内核未运行，正在拉起...");
      startWeb();
    }
  });
}

app.listen(port, () => {
  console.log(`服务启动于端口: ${port}`);
  startWeb();
  setInterval(keepalive, 30 * 1000);
});
