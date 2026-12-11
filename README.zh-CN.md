# TritonCal — UCSD TSS 周课表

[English](README.md) | 简体中文

TritonCal 是电脑端 Chrome / Arc 浏览器扩展。它读取 UCSD TSS 首页已经加载的课程，显示典型周和 Final 视图，完整显示课程代码、课名、时间和教室，并可导出日历文件（.ics）或独立的离线 HTML 课表。这是独立学生项目，与 UC San Diego 官方没有隶属或背书关系。

最新发布为 **[v0.10.0](https://github.com/Relay-studio-ucsd/TritonCal/releases/tag/v0.10.0)**，于 2026-12-11 发布桌面预览版。当前源码版本为 **0.10.0**：新增 TSS、Canvas、UCSD Podcasts、UCSD SSO、部分 UCSD 校园网站、UCSD Parking、PrairieLearn 和 UCSD HDH 的深色样式，八组可独立开关并选择主题，默认跟随全局，全局默认跟随系统。新版弹窗控制功能和外观，课表导出入口嵌入 TSS 页面。以下说明对应本次发布。Chrome 应用商店因开发者注册需付费，暂不上架，需要手动加载。

## 安装

不需要安装 Node、不需要打开开发者工具，也不需要复制接口响应。

1. 下载 [tritoncal-extension-preview-0.10.0.zip](https://github.com/Relay-studio-ucsd/TritonCal/releases/download/v0.10.0/tritoncal-extension-preview-0.10.0.zip) 并解压，得到 `extension` 文件夹。开发者也可以使用当前源码目录中的 `extension` 文件夹。
2. 在浏览器地址栏输入 `chrome://extensions` 并回车（Arc 也可输入 `arc://extensions`）。
3. 打开页面右上角的 **开发者模式 / Developer mode**。
4. 点击 **加载已解压的扩展程序 / Load unpacked**，选择解压出来的 `extension` 文件夹；选中的文件夹里应直接有 `manifest.json`。
5. 自己登录 [TSS 官网](https://tss.ucsd.edu/fiori/)，回到首页，**整页刷新一次**（Mac 按 `⌘R`，Windows 按 `Ctrl+R`）。
6. 在 TSS Student Overview 的 **Upcoming Classes** 卡片中，点击 **More** 旁的 **导出 / Export**，打开课表预览和导出界面。工具栏弹窗控制该入口是否开启（默认开启）；`Ctrl+Shift+K`（Mac 为 `⌘⇧K`）打开控制弹窗。

界面默认跟随浏览器界面语言：中文环境显示简体中文，其他语言显示英文。在工具栏弹窗中点击设置分类可直接进入对应区域，或点击 **详细设置** 打开完整设置页，使用 **界面语言** 选择 **跟随浏览器 / English / 简体中文**，修改后自动保存；导出面板不设语言菜单，课程内容始终保留 TSS 读取到的原文；此前手动选择会保留。浏览器会提示此扩展可在下方适配列表中的十六个明确主机运行，不覆盖其他子域名或第三方来源。只有 TSS 读取已加载的课表响应，其余站点仅调整外观。

## 功能

弹窗随当前页面变化：适配页面显示当前域名、网页报告的外观状态和独立适配开关；TSS 另外显示默认开启的课表导出开关，与外观互不影响。课表操作位于 TSS 的 Export 入口；页面无法响应时会明确显示状态不可用。本次 0.10.0 维护补丁完善了弹窗状态和登录加载外观。原有 SSO 开关包含 TSS Proxy 和明确的 UCSD Duo 主机，Duo 适配加载界面及已检查的安全密钥提示与失败页，包括标题、按钮、复选框、页脚和插图；已确认的 TSS ACS 中转页使用 TSS 开关且不显示课表操作。当前共十六个主机，版本仍为 0.10.0。重载扩展并刷新相关页面后生效。

- **智能卡片布局** 根据 TSS Student Overview 的可用宽度和内容高度自动编排，将 Upcoming Classes 和 Booked Courses 放在前面。Booked Courses 使用紧凑课程行；Booked Courses 和 DES 内容较高且空间充足时自动分成两栏。卡片完整展开，内部不设滚动条，适应窄窗口、分屏和宽屏。重排时平滑移动，并尊重系统“减少动态效果”设置。独立开关默认开启，位于 TSS 弹窗及“详细设置 → 网站设置 → TSS”；关闭即可恢复原站排列。深色卡片背后仍保留原站选择的背景图片。
- **典型周** 归并每周固定时段；**期末** 显示受支持的 UCSD 期末周内已读取的安排。
- 按课上色或单色（7 个预设色或自定义颜色）；每个课块完整显示课名、时间和教室。
- **界面语言** 只在独立设置页中配置；自动或手动选择会保存并同步，弹窗显示当前摘要，日期和星期随之切换。扩展管理页中的名称由浏览器决定。
- **设置** 采用左侧凸起导航、右侧连续设置章节；导航滚动定位，并随阅读位置高亮。站点导航保留 TSS、Canvas、Podcasts 和“其他网站”，后者合并 SSO、UCSD 网站、停车、PrairieLearn 与 HDH 的入口，各组偏好仍独立。全局设置包含语言、全局主题和关于；每个网站默认 **跟随全局**，也可独立选择 **跟随系统 / 浅色 / 深色**。全局主题默认跟随系统。课表的“外观”菜单只修改 TSS 主题；网站外观、课表导出和布局开关继续独立，修改自动保存。
- 独立设置页中的 **网站外观** 提供 **TSS、Canvas、UCSD Podcasts、UCSD SSO、UCSD 校园网站、UCSD Parking、PrairieLearn、UCSD HDH** 八组开关，默认均开启，并列出各组的明确域名。校园网站组有五个主机，HDH 组包含住宿门户、本科住房公开官网和 Pavo 住宿信息主机，取消某组只恢复该组的原样。弹窗提供当前网站的适配开关及设置分类摘要，通过 **详细设置** 进入设置页。样式覆盖导航、卡片、表格、表单、悬停和弹层，**浅色** 恢复原样。两个 UCSD SSO 网站适配登录与错误页外观，列出的 Duo 主机适配加载界面、安全密钥提示与失败页及校名字标。TSS 另外覆盖已确认的 ACS 中转页，其他认证路径保持排除；JavaScript 不读取输入内容或执行认证。未列出的来源、打印和系统强制色模式不做适配。图片和媒体保留原色，部分页眉字标和精确指定的导航、展开收起和 Duo 安全密钥图标单独适配深色背景。
- **日历 .ics** 导出当前 TSS 标签页实际收到的全部上课日期，按钮显示总条数。事件名称、课程类型、课名和教室保留读取到的原文，不受界面语言影响。
- **离线课表 .html** 生成独立网页（见下节）。

## 已适配的网站外观

每行由设置页中的一个开关控制。表中列出精确匹配的 HTTPS 主机和代表性适配区域，不代表每个页面或业务流程都已完整通过视觉验收；检查边界见下方 **数据与限制**。

| 设置分组 | 支持的主机与公共入口 | 适配区域 |
|---|---|---|
| TSS | [tss.ucsd.edu](https://tss.ucsd.edu/) | 页眉与导航、Fiori Elements 与 Product Home 两套加载骨架、概览卡片、课程详情表格、表单、日历和弹窗 |
| Canvas | [canvas.ucsd.edu](https://canvas.ucsd.edu/) | 首页课程卡片与加载占位图、课程导航、内容面板、日历、菜单和编辑器控件 |
| UCSD Podcasts | [podcast.ucsd.edu](https://podcast.ucsd.edu/) | 页眉、侧栏、目录与搜索表格、标签页、播放器和详情页框架 |
| UCSD SSO | [a5.ucsd.edu](https://a5.ucsd.edu/)、[tssproxy.ucsd.edu](https://tssproxy.ucsd.edu/)、[api-ce13a1a7.duosecurity.com](https://api-ce13a1a7.duosecurity.com/) | UCSD 登录与错误页布局、Proxy 初始配色声明，以及 Duo 加载界面、安全密钥提示及失败页；不参与认证 |
| UCSD 校园网站 | [students.ucsd.edu](https://students.ucsd.edu/)、[blink.ucsd.edu](https://blink.ucsd.edu/)、[catalog.ucsd.edu](https://catalog.ucsd.edu/)、[www.ucsd.edu](https://www.ucsd.edu/)、[ucsd.edu](https://ucsd.edu/) | 校园网站通用页眉、导航、卡片、表格、表单和公开折叠内容 |
| UCSD Parking | [ucsd.aimsparking.com](https://ucsd.aimsparking.com/) | 门户导航、面板、表格、提示和停车许可类别按钮 |
| PrairieLearn | [us.prairielearn.com](https://us.prairielearn.com/) | 导航、课程与表格框架、控件、代码块背景和语法颜色 |
| UCSD HDH | [hdh-web.ucsd.edu](https://hdh-web.ucsd.edu/)、[hdhughousing.ucsd.edu](https://hdhughousing.ucsd.edu/)、[pavo.ucsd.edu](https://pavo.ucsd.edu/) | 住宿门户框架、公开住房 FAQ 与费率页面，以及旧版 RMS 背景、表格和导航 |

## 手机离线课表（实验功能）

在电脑端周课表点击 **离线课表 .html**，会得到 `tritoncal-offline.html`。它只包含显示需要的课程信息，不包含 TSS 事件号和原始响应；保留下载时的语言，独立打开不需要插件或网络，并可按实际日期切换自然周。

离线文件也会保留下载时的主题偏好：**跟随系统** 会跟随打开文件的设备，手动选择的浅色或深色则继续生效。文件中的主题菜单可在当前会话切换样式。

可将文件传给自己的手机，用支持本地 HTML 的浏览器打开。文件预览器可能不运行网页脚本；如果只显示标题而没有课程，请反馈手机型号和打开方式。文件是下载时的快照，不会自动同步，选课变化后需重新下载。它包含个人课表，请勿当成插件安装包发给别人。手机真机尚未验收。

## 安装遇到问题

- **找不到扩展管理页**：在浏览器顶部地址栏输入 `chrome://extensions` 并回车，不要在网页的搜索框里输入。
- **没有“加载已解压的扩展程序”**：先打开扩展管理页右上角的“开发者模式”。
- **提示找不到清单文件**：ZIP 必须先解压，选择里面直接能看到 `manifest.json` 的文件夹。
- **找不到入口**：打开 TSS Student Overview，在 Upcoming Classes 卡片的 **More** 旁找到 **导出 / Export**；确认工具栏弹窗或“详细设置 → 网站设置 → TSS”中的“课表导出”已开启，重新加载扩展后刷新 TSS 首页。不会显示浮动入口。
- **导出按钮仍为灰色**：确认 TSS 自带的课程区域已正常加载，再完整刷新 TSS 首页。插件依赖页面本身收到的课表，无法替 TSS 补发请求。
- **典型周为空**：确认 TSS 已加载完整学期，只有达到频次条件的常规时段才显示。
- **Final 为空**：可能是期末日期尚未加载，或学期未被校历覆盖且 TSS 没有标记考试；请核对官网的 Final Examination。没有读取到课程不代表没有选课。

仍有问题时，反馈浏览器名称和工具栏弹窗中显示的状态文字。

## 更新和卸载

- **更新**：用新版本的 `extension` 文件夹替换原文件夹内容，在扩展管理页点击 TritonCal 的重新加载按钮，再刷新受影响的网站标签页。修改源码后也需要重新加载扩展并刷新页面。使用期间不要移动或删除该文件夹。
- **卸载**：在扩展管理页找到 TritonCal，点击 **移除 / Remove**，再刷新或关闭受影响的网站标签页。已下载的 `.ics` 和 `.html` 文件需自行删除。

## 分享与试用

给别人试用时**只分享** Release 的 ZIP 或 `extension` 文件夹，不要分享项目的 `input/` 目录，它可能含个人课表和学号。对方需要用自己的账号登录 TSS，并在自己的浏览器手动加载。

试用时检查什么（先完成电脑端，日历导入可选）：

- TSS Upcoming Classes 卡片中 More 旁的“导出”能否打开课表预览和导出？弹窗和设置页的功能开关能否移除、恢复入口，并与外观设置保持独立？
- 界面语言是否默认跟随浏览器，能否在设置页手动选择、同步到课表并更新弹窗摘要，还能恢复“跟随浏览器”？
- 全局主题是否默认跟随系统，各站点能否独立选择“跟随全局 / 跟随系统 / 浅色 / 深色”而不影响其他网站？课表主题能否与 TSS 设置同步？
- 检查常用 TSS 子页的导航、课程表格、表单、日期选择器、弹层和内嵌 TSS 视图是否可读，浅色模式能否恢复原样且不清空输入。
- 八组网站（含匹配的内嵌视图）能否跟随同一主题，每项开关是否只恢复对应分组的原样；检查任一 SSO 主机时不要分享或记录凭据。
- 典型周中每个固定时段是否只出现一次；Final 是否包含官网确认的期末，未标记项目是否注明“期末周安排”。
- 任意两门课的时间、课程名称和教室是否正确且完整显示。
- “按课上色”和“单色”能否切换；单色预设和自定义颜色是否立即生效、刷新后是否保留。

反馈格式：`浏览器：____；TSS 导出入口：正常/有问题；语言：正确/有问题；典型周和期末：正确/有问题；时间和教室：正确/有问题；问题描述：____。`

不需要提供账号、密码、学号或接口响应；若自愿发截图，只截插件区域。

## 数据与限制

插件只被动读取 TSS 页面已经收到的课表响应：不主动请求、不重放、不轮询 TSS，不自动点击，不参与登录，也不上传课表。Canvas、Podcasts、三个 SSO 主机、受支持的校园网站、UCSD Parking、PrairieLearn 和三个 HDH 主机仅应用内置 CSS 和文档根节点主题标记，不处理页面内容或表单输入；没有服务器、统计或在线翻译。课程只保存在当前标签页内存中，只有单色选择（存于 TSS 的本地存储）以及语言、主题和各站开关（存于扩展自身存储）保存在本地。导出的文件包含个人课表，请勿随意分享。详见 [隐私说明（英文）](extension/PRIVACY.md)。

- 只有 TSS 的 `Room` 有值时才显示教室；`Location` 可能只是校园名，插件不会把它当作教室。
- TSS 加载的数据不完整时，课表也不完整。典型周按“课程代码 + 类型 + section + 星期 + 起止时间 + 教室”归并，出现次数达到已读取周数一半（向上取整）才显示，考试不计入；目前没有学期筛选。
- Final 按 [UCSD 官方校历](https://blink.ucsd.edu/instructors/resources/academic/calendars/2026.html) 覆盖 2026 秋、2027 冬和春；这些学期的期中不进入 Final，说明文字会统计没有考试标记的安排，但不会改写课程原文，请以课程详情中的 Final Examination 为准。其他学期只显示 TSS 明确标记的考试，可能包含期中。Final 为空不代表没有考试。
- 安装插件后需刷新 TSS 首页，让页面重新加载课表；插件不会主动请求它。
- 目前以电脑端为主；Windows 外观和手机真机尚未验收。导出文件是快照，不会自动更新。
- TSS 排查覆盖首页、课程详情分区、学业历史、Holds、预约、个人/隐私页面、筛选弹窗，以及 My Timetable 的日、工作周、周和月视图。Missing Grades 仅检查了权限错误、公共空态和可访问的筛选控件，成绩记录无权访问。[MAINDOC.md §6.8](MAINDOC.md#68-site-wide-dark-appearance) 的逐页矩阵区分了截图、计算样式检查和不可访问状态。
- 实页检查覆盖已记录的 Canvas、Podcasts、a5 错误页与登录布局、部分校园页面、Parking/HDH 公共框架，以及代表性的住房公开首页、FAQ 和费率页。最新的临时源码预览还检查了 Parking 许可类别按钮颜色、PrairieLearn 代码块与语法颜色，以及 Pavo 旧版 RMS 背景、表头和导航，仅使用结构样式与不含私人记录或题目文本的裁切。预览需重载扩展并刷新页面才能持久生效，不代表安装版的所有状态均已验收。实际认证/MFA、付款、许可下单、住房申请、答题和提交均未作为业务流程执行；具体限制见 [MAINDOC.md §6.8](MAINDOC.md#68-site-wide-dark-appearance)。
- TSS 的导航占位栏和骨架加载屏已适配深色背景与动画配色。逐帧记录确认：初始背景变黑后，这些后续加载层仍曾闪白；加载检查现已覆盖这些阶段。Chrome 在 DOM 出现之前的空白帧及手动偏好的异步读取属于另外的启动限制。

## 开发

```sh
git clone https://github.com/Relay-studio-ucsd/TritonCal.git
cd TritonCal
npm test
npm run package
```

需要 Node.js ≥ 20，无 npm 依赖。`npm run package` 重新生成内置翻译，并按白名单在 `out/` 生成预览包和商店候选包。

`scripts/check-site-themes.cjs` 保留最初五站的合成页面，此前五组完整通过属于历史结果。当前 TSS 定向检查（`--tss-only`）、新增的 a5/Parking/PrairieLearn/HDH 检查 `scripts/check-additional-themes.cjs`，以及完整中英 `scripts/check-ui.cjs` 均已通过。新增检查用假数据覆盖简洁弹窗、详细设置入口、八组开关/域名、默认值、同步、恢复、对比度及图片保留。所有浏览器检查使用独立无头浏览器和本地服务，不访问真实站点或个人浏览器资料。两个 ZIP 均包含 37 个白名单文件，其中包含独立的 Duo 加载界面样式。命令和准确范围见 [MAINDOC.md §8](MAINDOC.md#8-fixtures-and-tests)；合成截图不代表已完成全站视觉验收。

全部技术文档（英文）见 [MAINDOC.md](MAINDOC.md)，AI 助手从 [AGENTS.md](AGENTS.md) 开始。个人抓取数据放在被忽略的 `input/`，生成物放在被忽略的 `out/`。
