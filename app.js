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

// 核心代理转发逻辑：将外部流量转发至内部 8080 端口
app.use(
  "/",
  createProxyMiddleware({
    target: "http://127.0.0.1:8080/",
    changeOrigin: true,
    ws: true,
    onError: (err, req, res) => {
      console.error('代理转发错误:', err.message);
      // 【修复关键】增加安全判断，防止在 WebSocket 错误时调用不存在的 writeHead 导致进程崩溃
      if (res && typeof res.writeHead === 'function') {
        res.writeHead(500, {
          "Content-Type": "text/plain",
        });
        res.end("代理转发错误，请检查核心进程是否运行。");
      } else if (res && res.destroy) {
        // 如果是 Socket 连接错误，直接销毁，不抛出异常
        res.destroy();
      }
    },
  })
);

/* keepalive 开始 */
function keepalive() {
  // 1. 自动访问自身域名，防止 Render 免费版休眠
  request(render_app_url, function (error, response, body) {
    if (!error && response.statusCode == 200) {
      console.log("自身保活请求成功");
    }
  });

  // 2. 本地进程检测，确保 web.js 始终运行
  exec("ps -ef", function (err, stdout, stderr) {
    if (err) {
      console.log("保活检测失败:" + err);
    } else {
      if (!stdout.includes("./web.js -c ./config.json")) {
        console.log("web.js 未运行，正在重新启动...");
        startWeb();
      }
    }
  });
}

setInterval(keepalive, 30 * 1000); // 每30秒保活一次
/* keepalive 结束 */

function startWeb() {
  // 确保 web.js 有执行权限并带参数启动
  let startWebCMD = "chmod +x ./web.js && ./web.js -c ./config.json >/dev/null 2>&1 &";
  exec(startWebCMD, function (err, stdout, stderr) {
    if (err) {
      console.log("启动 web.js 失败:" + err);
    } else {
      console.log("启动 web.js 成功!");
    }
  });
}

app.listen(port, () => {
  startWeb();
  console.log(`服务已在端口 ${port} 启动`);
});
