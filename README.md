# Chrome 插件与油猴脚本

每个项目独立维护。点击项目名查看配置、使用方法和测试说明，或直接选择安装。

| 项目 | 类型 | 功能 | 安装 |
| --- | --- | --- | --- |
| [Marketplace 商家助手](./marketplace/) | 油猴脚本 | Facebook 客户消息推送、商品草稿、定时发布、AI 翻译和销售回复 | [安装商家助手](https://raw.githubusercontent.com/maomao0532/chrome-plugins/main/marketplace/marketplace-ai.user.js) |
| [快速填充 Quick Fill](./quick-fill/) | 油猴脚本 | 通过快捷键填入常用文字，支持模板变量和固定输入框 | [安装快速填充](https://raw.githubusercontent.com/maomao0532/chrome-plugins/main/quick-fill/quick-fill.user.js) |

## 安装与升级

1. 在浏览器中安装 [Tampermonkey](https://www.tampermonkey.net/)，为扩展开启用户脚本权限。
2. 选择上表的安装链接，核对脚本名称和权限后确认安装。若浏览器只显示源码，可将完整内容粘贴到油猴编辑器保存。
3. 打开目标网站并刷新。Marketplace 的旧版与 AI 版只需启用一份。无需账号即可下载 [收件箱](./marketplace/inbox.html) 和 [商品发布](./marketplace/listing.html) 两个 HTML 文件，放在同一目录离线体验。

**Quick Fill 迁移提醒**　原先从仓库根目录安装的用户，请从上表重新安装一次以更新下载地址。保留原脚本名称和命名空间，无需先卸载。

## 新增项目

- 在根目录创建独立文件夹，使用小写英文和短横线命名。将说明、源码、测试和演示放在该文件夹中。
- 油猴脚本提供 .user.js 入口，并让脚本头部的更新地址指向对应子目录。发布新版本时递增版本号。
- Chrome 扩展提供 manifest.json，并在项目说明中注明构建命令和“加载已解压的扩展程序”所需目录。
- 在上表登记功能和安装方式。提交前在项目目录内运行测试，勿提交密钥、客户消息或个人配置。
