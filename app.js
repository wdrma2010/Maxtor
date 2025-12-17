const express = require("express");
const app = express();
const port = process.env.PORT || 3000;
var exec = require("child_process").exec;
const os = require("os");
const { createProxyMiddleware } = require("http-proxy-middleware");
var request = require("request");
const render_app_url = "https://" + process.env.RENDER_EXTERNAL_HOSTNAME;

app.get("/", (req, res) => {
  res.send("hello world");
});

// 状态查看接口
app.get("/status", (req, res) => {
  let cmdStr = "ps -ef";
  exec(cmdStr, function (err, stdout, stderr) {
    if (err) {
      res.type("html").send("<pre>命令行执行出错：\n" + err + "</pre>");
    } else {
      res.type("html").send("<pre>命令行执行结果：\n" + stdout + "</pre>");
    }
  });
});

// 手动启动核心 Web 代理接口
app.get("/start", (req, res) => {
  let cmdStr = "./web.js -c ./config.json >/dev/null 2>&1 &";
  exec(cmdStr, function (err, stdout, stderr) {
    if (err) {
      res.send("命令行执行错误：" + err);
    } else {
      res.send("命令行执行结果:web.js启动成功!");
    }
  });
});

// 核心代理转发逻辑：将所有 WebSocket 请求转发至内部 8080 端口
app.use(
  "/",
  createProxyMiddleware({
    target: "http://127.0.0.1:8080/",
    changeOrigin: true,
    ws: true,
    onError: (err, req, res) => {
      res.writeHead(500, {
        "Content-Type": "text/plain",
      });
      res.end("代理转发错误，请检查核心进程是否运行。");
    },
  })
);

/* keepalive 开始 */
function keepalive() {
  // 1. 自动访问 Render 自身域名，防止服务进入休眠
  request(render_app_url, function (error, response, body) {
    if (!error && response.statusCode == 200) {
      console.log("自身保活请求成功");
    } else {
      console.log("自身保活请求失败: " + error);
    }
  });

  // 2. 本地进程检测，确保 web.js 始终运行
  exec("ps -ef", function (err, stdout, stderr) {
    if (err) {
      console.log("保活检测失败:" + err);
    } else {
      if (stdout.includes("./web.js -c ./config.json")) {
        console.log("保活检测：web.js 正在运行");
      } else {
        console.log("保活检测：web.js 未运行，正在尝试重启...");
        startWeb();
      }
    }
  });
}

// 每 30 秒执行一次保活检测
setInterval(keepalive, 30 * 1000);
/* keepalive 结束 */

// 启动核心代理程序的函数
function startWeb() {
  let startWebCMD = "chmod +x ./web.js && ./web.js -c ./config.json >/dev/null 2>&1 &";
  exec(startWebCMD, function (err, stdout, stderr) {
    if (err) {
      console.log("启动 web.js 失败:" + err);
    } else {
      console.log("启动 web.js 成功!");
    }
  });
}

// 启动 Express 服务
app.listen(port, () => {
  startWeb(); // 启动时自动运行核心代理
  console.log(`服务已在端口 ${port} 启动`);
});
