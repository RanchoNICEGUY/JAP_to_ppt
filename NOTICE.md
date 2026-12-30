# 说明与第三方材料

本候选沿用 [JAP_to_ppt](https://github.com/RanchoNICEGUY/JAP_to_ppt) 的一词一页、全半角词条格式、课次、可调字号与文件命名。预览、示例词汇、页面样式、解析、ZIP 写入与幻灯片生成逻辑在本次候选中重新编写。没有带入原词表、原文档片段、二进制打印机设置、宣传内容或第三方脚本。

上游核验版本未提供明确的再分发许可。本候选未授予新的开源许可。公开发布、许可选择和素材授权须由相关权利人确认。使用者需确保有权使用其自行输入的内容。

## 文件格式与资源

文档结构参照 [ECMA-376](https://ecma-international.org/publications-and-standards/standards/ecma-376/) 和 [Microsoft 的 PresentationML 结构文档](https://learn.microsoft.com/office/open-xml/presentation/structure-of-a-presentationml-document)。XML 中的标准命名空间用于标记格式，生成过程不会向这些地址发起请求。

运行时只使用浏览器内置接口。图标为页面自绘的几何线条。字体只引用系统字体名称，不分发字体。没有捆绑 JSZip、FileSaver.js、演示文稿模板、外部媒体或教师课件。

## 开发验证工具

浏览器测试使用 [Playwright](https://github.com/microsoft/playwright) 和 Chromium。结构复核使用 [Microsoft Open XML SDK](https://github.com/dotnet/Open-XML-SDK)。这些开发工具及其安装包未随网页分发。
