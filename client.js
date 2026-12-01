/**
 * dsh-notes 网页客户端：侧栏「工作台」图标 + 主面板（素材库 / 文案 / 写作 三板块）。
 *
 * 布局：左边文件树，右边编辑 / 阅读区。
 *   - 左：库根目录的递归树（可拖动改宽）、搜索、新建 / 重命名 / 移动 / 回收站
 *   - 右：编辑模式（Markdown 源码）与阅读模式（渲染后），带上划线与电子书阅读
 * 数据来自同源 /dsh-notes/vault/*（Host 半 index.js 注册的路由，
 * 直接读写磁盘上的库根目录，不落副本）。
 *
 * ⚠️ 便签（分组 / 待办 / 回收站）已于 2026-11-04 整体移除，只保留笔记库。
 */
window.__ModuleLoader__.load({
  id: 'dsh-doclib',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const Fragment = React.Fragment
    const { useState, useEffect, useLayoutEffect, useRef, useMemo } = React

    const NS = 'dsh-notes'
    const PANEL_ID = 'notes'
    const SAVE_DELAY = 600

    const DICT = {
      zh: {
        panel: '工作台',
        // ── [工作台三板块] ──
        tabVault: '素材区',
        wsLabel: '工作台区域',
        wsShared: '四板块共用',
        wsPickTitle: '选择工作台区域（四个板块共用同一个工作区）',
        asideChapter: '章节',
        asideAssistant: '工作台助手',
        asidePreset: '工作台预设',
        assistantHint: '让助手读这篇，或说改哪里…',
        tabCopy: '文案区',
        tabWrite: '写作区',
        tabVaultDesc: '笔记、资料、电子书',
        tabCopyDesc: '公众号、专栏、产品文案',
        tabWriteDesc: '短篇与长篇小说',
        tabTrash: '回收站',
        tabTrashDesc: '删除的文件，可恢复',
        vaultNew: '新建',
        tocEmpty: '这个文件没有标题',
        tocEmptyNoDoc: '选一个文件后，这里会显示它的章节结构。',
        tocCollapse: '收起大纲',
        tocExpand: '展开大纲',
        vaultRecent: '最近打开',
        vaultPickTitle: '选择笔记库文件夹',
        vaultPickHint: '粘贴一个文件夹的完整路径作为笔记库根目录，例如 S:\\笔记库。之后这个文件夹（含子文件夹）里的 md 和图片都能在这里读写。',
        vaultPickPlaceholder: '文件夹完整路径',
        vaultPickConfirm: '使用这个文件夹',
        vaultSwitchConfirm: '切换到这个目录',
        vaultSwitchEmpty: '请填写文件夹路径',
        vaultTreeTitle: '文件',
        vaultExpandAll: '全部展开',
        vaultCollapseAll: '全部收起',
        vaultOpenFolder: '打开文件夹',
        vaultHistory: '历史版本',
        vaultHistoryEmpty: '还没有历史版本；改动保存后会自动留一份（5 分钟内最多一份）',
        vaultSnapshotTaken: '已拍快照',
        vaultSnapshotRestored: '已从快照恢复',
        vaultRestore: '恢复这份',
        vaultSnapshotRestoreConfirm: '用这份历史版本覆盖当前内容？当前内容会先自动存一份，可以再回来。',
        vaultCopyAll: '复制全文',
        vaultCopyPath: '复制路径',
        vaultPathCopied: '路径已复制',
        vaultCopyFile: '复制文件',
        vaultFileCopied: '已复制文件',
        vaultCopyFileFailed: '复制文件失败：',
        vaultSendChatNew: '发送到新对话',
        vaultRename: '重命名',
        /* 树操作提示（2026-11-18 左栏改树后新增） */
        vaultRenamePrompt: '新名字',
        vaultRenamed: '已重命名',
        vaultRenameFailed: '重命名失败：',
        vaultMovePrompt: '移动到哪个目录（相对库根，例如 文案/已发布）',
        vaultMoveFailed: '移动失败：',
        vaultDeleteConfirm: '确定删除',
        vaultDeleted: '已移入回收站',
        vaultDeleteFailed: '删除失败：',
        /* 左栏视图切换 */
        vaultSearch: '搜索全库',
        vaultSearchEmpty: '没有匹配的笔记',
        vaultTrashPanel: '回收站',
        vaultTrashEmpty: '回收站是空的',
        vaultTrashRestore: '恢复',
        vaultTrashClear: '清空回收站',
        // ── [回收站板块 · 工作台第四板块] ──
        trashHint: '工作台里删掉的文件都收在这里，可以单条恢复到库根目录。',
        trashRootLabel: '库根',
        trashRootGroup: '库根目录',
        trashDeletedAt: '删除于',
        trashClearConfirm: '确认清空',
        vaultMoveTo: '移动到…',
        vaultMoveRoot: '素材库根',
        vaultMoveHere: '（当前位置）',

        // ── [文件树排序切换] ──
        vaultSort: '排序',
        vaultSortName: '按名称',
        vaultSortDate: '按修改时间',
        vaultSortSize: '按体积',
        vaultSortClear: '清除手动排序',
        vaultSortTitle: '切换文件树的排序方式',
        vaultFolderHint: '这是文件夹。点标题可以改名，也可以用右键菜单；在左侧文件列表里点文件查看内容。',
        vaultMoved: '已移动',
        vaultDeleteDirWarn: '文件夹里的所有内容会一起移入回收站',
        vaultFormatBoldSample: '加粗文字',
        vaultFormatCodeSample: '代码',
        mdCtxParagraph: '正文',
        mdCtxHeading: '标题',
        mdCtxBold: '加粗',
        mdCtxItalic: '斜体',
        mdCtxCode: '行内代码',
        mdCtxQuote: '引用',
        mdCtxBullet: '无序列表',
        mdCtxTodo: '待办事项',
        mdCtxHr: '分隔线',
        mdCtxCopy: '复制',
        mdCtxPaste: '粘贴为纯文本',
        mdCtxPasteRich: '带格式粘贴',
        mdCtxPasteImage: '粘贴图片',
        mdCtxNoImageInClipboard: '剪贴板里没有图片',
        mdCtxClipboardDenied: '无法读取剪贴板内容',
        mdCtxFormat: '添加格式',
        mdCtxInsertEdit: '插入与编辑',
        mdCtxInsertImage: '插入图片',
        mdCtxImgCopy: '复制图片',
        mdCtxImgDelete: '删除图片',
        assistPresetToolsEmpty: '当前主控暂未挂载专属技能',
        mdCtxItalicSample: '斜体文字',
        // ── [t7 视觉主题] ──
        readerBg: '背景',
        readerBgAuto: '默认',
        readerBgWhite: '纯白',
        readerBgCream: '米黄纸质',
        readerBgGreen: '淡绿护眼',
        readerBgDark: '夜间深色',
        readerSettingsFailed: '阅读偏好没能保存，下次打开会回到默认',
        // ── [t5 划线标注] ──
        // ── [t8 章节导航] ──
        tocPanel: '目录',
        tocParseFailed: '这本电子书的章节解析失败',
        tocJumpTo: '点击跳到这一章',
        // ── [t4 阅读排版] ──
        readerFont: '正文字体',
        readerFontAuto: '主题默认',
        readerFontYahei: '微软雅黑',
        readerFontNoto: 'Noto Sans SC',
        readerFontSong: '宋体',
        readerFontHei: '黑体',
        readerFontKai: '楷体',
        readerFontFang: '仿宋',
        readerZoom: '字号',
        readerLine: '行距',
        vaultReload: '刷新',
        vaultNewFile: '新建文件',
        vaultNewMd: '新建 md 文件',
        vaultNewDir: '新建文件夹',
        vaultDelete: '删除',
        vaultSaving: '保存中…',
        vaultSaveFailed: '保存失败',
        vaultSaved: '已保存',
        // ── [工作台 ↔ 会话] ──
        assistUnbound: '未绑定',
        assistIdle: '空闲',
        assistRunning: '运行中',
        assistOpen: '打开会话',
        assistSessionMenu: '会话',
        assistOpenFull: '打开完整会话',
        /* 助手栏收起（2026-11-18 大王要求：写作助手能收起到侧边） */
        assistCollapse: '收起侧边栏',
        assistFold: '往下收助手',
        assistUnfold: '展开助手',
        assistYou: '我',
        assistAi: '助手',
        assistHistoryLoading: '读取对话中…',
        assistHistoryEmpty: '还没有对话。问一句试试，或点上面的「会话」打开完整对话。',
        assistHistoryMore: '只显示最近 80 条，更早的请点「打开会话」查看。',
        assistExpand: '展开侧边栏',
        assistNew: '新会话',
        assistConfirmNew: '确认新会话？',
        assistConfirmArchive: '确认归档？',
        assistSend: '发送',
        assistNoService: '当前环境没有会话服务，发不出去',
        /* 会话区常驻（2026-11-18） */
        assistCreateSession: '新建会话',
        assistDeleteSession: '归档',
        assistDeleting: '归档中…',
        assistSendFailed: '发送失败：',
        assistNeedWorkspace: '先点顶栏的「工作台区域」选一个文件夹，这个工作台才会有会话',
        assistNeedProject: '请先在左侧选择或新建一个写作项目，每个项目拥有独立的写作助手会话',
        assistThinking: '正在思考…',
        assistToolRunning: '正在调用工具：',
        assistWriting: '正在撰写回复…',
        assistMention: '引用项目文件 (@)',
        assistMentionEmpty: '当前没有可引用的文件',
        assistApplyInsert: '插入光标',
        assistApplyAppend: '追加末尾',
        assistApplyReplace: '替换选中',
        assistApplyCopied: '已复制',
        assistApplied: '已写入正文',
        assistNeedSelection: '请先在正文里选中一段文字',
        assistDiskSynced: '助手已更新当前文档',
        assistAbort: '中断当前回复',
        assistAborted: '已中断',
        assistAbortFailed: '中断失败：',
        assistApplyAppendTip: '将这条回复空两行追加到当前打开的正文末尾（支持 Ctrl+Z 撤销）',
        assistApplyNoDocTip: '请先在左侧打开一个可编辑的正文或稿件',
        assistCopyTip: '复制这条回复的纯文本到剪贴板',
        assistCtxCurrent: '当前引用：',
        assistCtxProjectOnly: '当前项目：',
        assistCtxNone: '未选择文件（点左侧打开文件后自动引用）',
        assistCtxDirty: '未保存',
        assistPresetFallback: '通用预设',
        writeQuickContinue: '续写本章',
        writeQuickDialog: '润色对白',
        writeQuickSetting: '核对设定',
        writeQuickOutline: '梳理章纲',
        copyQuickRewrite: '改写顺畅',
        copyQuickCompress: '精简压缩',
        copyQuickTitles: '起 5 个标题',
        copyQuickWechat: '公众号结构',
        assistModel: '模型',
        assistModelPick: '选择模型',
        assistSkill: '选择技能',
        assistSkillSelect: '选择技能',
        assistSkillSearch: '搜索技能',
        assistSkillManage: '管理技能…',
        assistSkillNoMatch: '没有匹配的技能',
        assistSkillEmpty: '没有可用技能',
        assistModelLoading: '模型加载中…',
        assistModelEmpty: '没有可用模型',
        assistModelFailed: '模型切换失败：',
        wsPickManual: '选择文件夹…',
        vaultConflict: '文件已被外部程序修改，已重读最新内容',
        vaultUnsupported: '这个文件不支持在页面里编辑',
        vaultMediaVideo: '视频',
        vaultMediaAudio: '音频',
        vaultMediaHint: '视频和音频不在页面里播放，点下面的按钮用系统播放器打开。',
        vaultMediaOpen: '用系统播放器打开',
        vaultMediaOpened: '已交给系统播放器',
        vaultMediaFailed: '打开失败：',
        vaultEmptyDir: '这个文件夹是空的',
        vaultSelectFirst: '在左边选一个文件',
        ok: '确定',
        vaultEmptySub: '左边是按目录排的整库文件；点开一个 md 就能在这里阅读或编辑。',
        vaultLibEmpty: '这个库还是空的',
        vaultLibFixed: '素材 / 文案 / 写作 是固定库，不能删除或改名',
        vaultNamePlaceholder: '名称',
        /* 新建命名框（2026-11-24）：不写名字就不会真的建出来 */
        vaultNamePrompt: '输入标题名',
        vaultNamePromptHint: '不输入就不会新建',
        imagePasteFailed: '图片粘贴失败：',
        vaultConfirmDelete: '确认删除',
        modeEdit: '编辑',
        /* 只读标记：电子书（mobi/azw3）这类不能写回的文件，在标题行右侧标一下 */
        readOnlyBadge: '只读',
        readOnlyBadgeTip: '这份文件是只读格式，能看不能改',
        // ── [全文搜索] ──
        docFind: '在本文中查找',
        readerFoldAll: '全部收起标题',
        readerUnfoldAll: '全部展开标题',
        search: '搜索全部便签',
        cancel: '取消',
        confirm: '确定',
        assistPresetTools: '专属技能',
        assistHistoryLabel: '历史会话（点选找回）',
        assistHistoryCurrent: '当前',
        assistHistoryEmpty: '暂无其他历史会话',
        assistPresetToolsHint: '当前主控已挂载的专属技能快捷方式（插入 /技能名，不自动发送）',
        copyQuickDeslop: '去 AI 味',
        copyQuickAnalyze: '短篇拆书',
        writeQuickDeslop: '去 AI 味',
        saving: '保存中…',
        saved: '已保存',
        loading: '加载中…',
        copy: '复制',
        copied: '已复制',
        todo: '待办',
        // ── [文案台 · 排版占位版] ──
        copySearch: '搜索稿件',
        copyStatusPrefix: '状态：',
        copyWordUnit: '字',
        copyMinutesPrefix: '约 ',
        copyMinutesUnit: ' 分钟',
        copyTbRewrite: '改写',
        copyTbCompress: '压缩',
        copyTbCopyMp: '复制公众号格式',
        copyParaUnit: '段落',
        copyReadTime: '预计阅读',
        copySavedAt: '自动保存于 ',
        copyAssistant: '文案助手',
        copyAssistantInput: '说点什么，或者贴一段稿子过来…',
        vaultAssistant: '素材助手',
        vaultAssistantInput: '生图/生视频/配音/查资料或整理素材…',
        // ── [文案台 · 接真实数据] ──
        copyEmptyDir: '库里还没有「文案」文件夹',
        copyEmptyDirSub: '新建一篇稿件，或在库根建一个「文案」文件夹放 .md 稿件',
        copyEmptyList: '没有找到稿件',
        copyPickFirst: '在左边选一篇稿件',
        copyPickFirstSub: '左边是按目录排的文案稿件；点开一篇就能在这里继续写，也可以新建一篇。',
        searchClear: '清空搜索',
        copyNoMatch: '没有匹配的稿件',
        copyAll: '全部',
        copyUntitled: '未命名稿件',
        copyWordUnitShort: '字',
        copyNewDraft: '新建稿件',
        copyDrafts: '稿件',
        copyNewDraftName: '新稿件',
        copyNewGroup: '新建分组',
        panelHide: '收起左栏',
        panelShow: '展开左栏',
        copyLoadFailed: '稿件读取失败：',
        copyNoMetaHint: '这篇没有元数据，状态按「草稿」显示',
        copyStatusDraft: '草稿',
        copyStatusDoing: '进行中',
        copyStatusReady: '待发布',
        copyStatusDone: '已发布',
        copyStatusArchived: '归档',
        copyDirty: '有改动',
        copySaved: '已保存',
        copySaving: '保存中…',
        copySaveFailed: '保存失败：',
        copyBold: '加粗',
        copyH2: '二级标题',
        copyList: '列表',
        copyQuote: '引用',
        copyImage: '插入图片',
        copyNoSelection: '先选中一段文字',
        copySendToAssist: '已发送到助手',
        copyNeedSession: '先在右栏发一句话，助手会话才会建立',
        copyCopiedMp: '已按公众号格式复制',
        copyCopyFailed: '复制失败',
        copyRewritePrompt: '请改写下面这段文字，保持原意，让它更顺畅（只回改好的文字）：',
        copyCompressPrompt: '请压缩下面这段文字，去掉冗余但不能丢信息（只回压缩后的文字）：',
        copyRestore: '撤销',
        // ── [AI 改写接回正文] ──
        copyAiWorking: '等助手回复…',
        copyAiDone: '已替换正文',
        copyAiEmpty: '助手这轮没写出文字，正文没动',
        copyAiTimeout: '等太久了（2 分钟），结果可能还在会话里，去右栏看看',
        copyAiFailed: 'AI 请求失败：',
        copyConfirmWhole: '没选中文字，会把整篇（{n} 字）都发出去，确定吗？',
        wsPickHint: '粘贴一个文件夹的完整路径作为工作台区域（四个板块共用）：',        // ── [素材库三栏] ──
        vaultFootWords: '字',
        vaultFootPara: '段落',
        // ── [写作台 · 排版占位版] ──
        writeSearch: '搜索章节、人物、设定…',
        // ── [写作台 · 接真实数据] ──
        writeLoading: '读取项目…',
        writeNoDir: '库里还没有「写作」文件夹',
        writeNoDirSub: '新建一个项目，会自动建好 项目.md 与 正文、人物、地点、情节线 四个目录',
        writeNoProject: '还没有项目',
        writeNewProject: '新建项目',
        /* 项目删除（2026-11-18） */
        writeDeleteConfirm: '确定删除项目',
        writeDeleteConfirmSub: '整个项目文件夹会移入回收站，之后可从回收站恢复。',
        writeProjectDeleted: '项目已移入回收站',
        writeDeleteFailed: '删除失败：',
        writeNewProjectPrompt: '新项目名：',
        writeNewProjectDefault: '未命名项目',
        writeProjectCreated: '项目已建好',
        /* 结构编辑：改名 / 加卷 / 加章 / 删卷 / 删章（2026-11-18 大王需求） */
        writeRenameProject: '重命名项目',
        writeRenameVolume: '重命名卷',
        writeRenameChapter: '重命名章',
        writeNewVolume: '新增卷',
        writeNewChapter: '新增章',
        writeProjectNamePrompt: '书名',
        writeVolumeNamePrompt: '卷名',
        writeChapterNamePrompt: '章名',
        writeNewVolumeDefault: '新卷',
        writeNewChapterDefault: '新章',
        writeNameRequired: '名字不能为空',
        writeProjectRenamed: '书名已改',
        writeVolumeAdded: '已加一卷',
        writeVolumeRenamed: '卷名已改',
        writeVolumeDeleted: '卷已移入回收站',
        writeChapterAdded: '已加一章',
        writeChapterRenamed: '章名已改',
        writeChapterDeleted: '章已移入回收站',
        writeDeleteVolumeConfirm: '确定删除这一卷？',
        writeDeleteVolumeSub: '这一卷下的所有章与正文文件都会移入回收站。',
        writeDeleteChapterConfirm: '确定删除这一章？',
        writeDeleteChapterSub: '这一章的正文文件会移入回收站，之后可以恢复。',
        writeAddVolumeTip: '在最后追加一卷',
        writeAddChapterTip: '给这一卷加一章',
        writeAddSettingKindTip: '新建一个设定分类',
        writeRenameSettingKind: '重命名分类',
        writeRenameSettingKindPrompt: '分类名',
        writeSettingKindDefault: '新分类',
        writeSettingKindAdded: '已新建设定分类',
        writeSettingKindRenamed: '分类名已改',
        writeSettingKindDeleted: '分类已移入回收站',
        writeDeleteSettingKindConfirm: '确定删除这个设定分类？',
        writeDeleteSettingKindSub: '这一篇会移入回收站，之后可以恢复。',
        writeCharacters: '人物',
        writeAddCharacterTip: '新建一个人物',
        writeCharacterDefault: '新人物',
        writeCharacterAdded: '已新建人物',
        writeCharacterNamePrompt: '人物名',
        writeRenameCharacter: '重命名人物',
        writeCharacterRenamed: '人物名已改',
        writeCharacterDeleted: '人物已移入回收站',
        writeDeleteCharacterConfirm: '确定删除这个人物？',
        writeDeleteCharacterSub: '这一篇会移入回收站，之后可以恢复。',
        writeProjects: '项目',
        writeLoadFailed: '读取失败：',
        writeSaveFailed: '保存失败：',
        writeLoadingProject: '打开项目…',
        writeUntitledVolume: '未命名卷',
        writeUntitledChapter: '未命名章',
        writeNoBodyYet: '还没有正文，点一下就开始写',
        writeAttachFailed: '建正文文件失败：',
        writePickChapter: '从左边选一章',
        writePickProject: '从左边选一个项目',
        writePickChapterSub: '选中章节后这里显示正文，可阅读可编辑',
        writeDirty: '有改动',
        writeSaving: '保存中…',
        writeNoStructure: '项目.md 里还没写卷章结构',
        writeClose: '关闭',
        writeNoBody: '这章还没有正文，先写一点再让助手帮忙',
        writeSentToAssist: '已发送到助手',
        writePromptContinue: '请顺着下面这段文字续写，保持语感与人物口吻（只回续写的部分）：',
        writePromptDialog: '请润色下面这段的对白，让每个人说话更像自己（只回改好的文字）：',
        writePromptOutline: '这是我的卷章结构，请帮我看节奏与伏笔分布，指出哪里可能拖或断（不用改写正文）：',
        writeAiWorking: '等助手回复…',
        writeAiDone: '已写回正文',
        writeAiEmpty: '助手这轮没写出文字，正文没动',
        writeAiTimeout: '等太久了（2 分钟），结果可能还在会话里，去右栏看看',
        writeAiFailed: 'AI 请求失败：',
        writeConfirmWhole: '没选中文字，会把整篇（{n} 字）都发出去，确定吗？',
        writeVol1: '第一卷 · 涨潮',
        writeVol1Count: '8 章',
        writeVol2: '第二卷 · 退潮',
        writeVol2Count: '待排',
        writeCh1: '涨潮之前',
        writeCh2: '那封信的落款',
        writeCh3: '旧码头的那场雨',
        writeCh4: '（待稿）',
        writeBodyGroup: '正文',
        writeSettings: '设定',
        writeSettingCount: '4',
        writeSetChars: '人物小传',
        writeSetCharsSub: '7 个角色 · 更新时间 3 天前',
        writeSetMap: '雾港地图与年表',
        writeSetMapSub: '修订于 3 天前',
        writeSetHooks: '伏笔清单',
        writeSetHooksSub: '未回收 5 条',
        writeDocTitle: '第三章 · 旧码头的那场雨',
        writePillBook: '长篇 · 第一卷',
        writePillPov: 'POV：林砚',
        writePillWords: '1,940 / 2,500 字',
        writePillStatus: '草稿',
        writeTbBody: '正文',
        writeTbQuote: '引用段落',
        writeTbContinue: '续写',
        writeTbDialog: '对白润色',
        writeTbOutline: '大纲表',
        writeP1: '雨是从傍晚开始下的。林砚站在旧码头的棚子底下，看着水面被砸出一层细密的白点。',
        writeP2: '他把手插进外套口袋，指尖碰到那封信的边角——已经被他摸得起了毛。',
        writeP3: '「你还是来了。」',
        writeP4: '声音从背后传来。他没有回头，因为他早就知道那是谁。',
        writeP5: '灯塔的光每七秒扫过一次水面，把两个人的影子拉长，又收回去。',
        writeP6: '沈叙走到他旁边，也把手插进口袋。两个人就这么站着，谁都没有先说话。',
        writeP7: '「船早就沉了。」林砚说。',
        writeP8: '「人没沉。」',
        writeP9: '雨忽然大起来，棚顶被敲得响，像有人在上面撒石子。',
        writeP10: '他想起十七岁那年，也是这样的雨。那时候他以为只要跑得够快，就不会被任何东西追上。',
        writeP11: '「我娘走之前，」他终于开口，「一直在念一个名字。不是我的。」',
        writeP12: '沈叙没有说话，只是伸手去摸火柴。风太大了，划了三根才点着。',
        writeWordUnit: '字',
        writeFootParas: '段落',
        writeSaved: '已保存',
        writeAssistant: '写作助手',
        writeTask1: '按情绪曲线改写开头雨景',
        writeTask2: '正在续写对白…',
        writeTask3: '核对灯塔位置是否矛盾',
        writeInput: '让助手续写，或说改哪里…',
      },
      en: {
        panel: 'Workbench',
        // ── [Workbench tabs] ──
        tabVault: 'Assets',
        wsLabel: 'Workspace',
        wsShared: 'Shared',
        wsPickTitle: 'Choose the workspace (all four boards share one)',
        asideChapter: 'Chapters',
        asideAssistant: 'Workbench assistant',
        asidePreset: 'Preset',
        assistantHint: 'Ask the assistant to read this, or say what to change…',
        tabCopy: 'Copy',
        tabWrite: 'Writing',
        tabVaultDesc: 'Notes, material, ebooks',
        tabCopyDesc: 'Articles, columns, product copy',
        tabWriteDesc: 'Short stories and novels',
        tabTrash: 'Trash',
        tabTrashDesc: 'Deleted files you can restore',
        vaultNew: 'New',
        tocEmpty: 'No headings in this file',
        tocEmptyNoDoc: 'Pick a file and its outline shows up here.',
        tocCollapse: 'Collapse outline',
        tocExpand: 'Expand outline',
        vaultRecent: 'Recently opened',
        vaultPickTitle: 'Pick your vault folder',
        vaultPickHint: 'Paste the full path of a folder to use as the vault root, e.g. S:\\Notes. Files inside become readable and editable here.',
        vaultPickPlaceholder: 'Full folder path',
        vaultPickConfirm: 'Use this folder',
        vaultSwitchConfirm: 'Switch to this folder',
        vaultSwitchEmpty: 'Enter a folder path',
        vaultTreeTitle: 'Files',
        vaultExpandAll: 'Expand all',
        vaultCollapseAll: 'Collapse all',
        vaultOpenFolder: 'Open folder',
        vaultHistory: 'History',
        vaultHistoryEmpty: 'No versions yet — one is kept automatically after a change (at most one per 5 min)',
        vaultSnapshotTaken: 'Snapshot taken',
        vaultSnapshotRestored: 'Restored from snapshot',
        vaultRestore: 'Restore',
        vaultSnapshotRestoreConfirm: 'Replace the current content with this version? The current one is saved first, so you can come back.',
        vaultCopyAll: 'Copy full text',
        vaultCopyPath: 'Copy path',
        vaultPathCopied: 'Path copied',
        vaultCopyFile: 'Copy file',
        vaultFileCopied: 'File copied',
        vaultCopyFileFailed: 'Copy file failed: ',
        vaultSendChatNew: 'Send to a new chat',
        vaultRename: 'Rename',
        /* 树操作提示（2026-11-18） */
        vaultRenamePrompt: 'New name',
        vaultRenamed: 'Renamed',
        vaultRenameFailed: 'Rename failed: ', 
        vaultMovePrompt: 'Move to folder (relative to library root, e.g. 文案/published)',
        vaultMoveFailed: 'Move failed: ', 
        vaultDeleteConfirm: 'Delete',
        vaultDeleted: 'Moved to trash',
        vaultDeleteFailed: 'Delete failed: ', 
        /* 左栏视图切换 */
        vaultSearch: 'Search vault',
        vaultSearchEmpty: 'No matching notes',
        vaultTrashPanel: 'Trash',
        vaultTrashEmpty: 'Trash is empty',
        vaultTrashRestore: 'Restore',
        vaultTrashClear: 'Empty trash',
        // ── [Trash board · fourth workbench board] ──
        trashHint: 'Everything deleted in the workbench is kept here and can be restored one by one to the vault root.',
        trashRootLabel: 'Vault root',
        trashRootGroup: 'Vault root',
        trashDeletedAt: 'Deleted',
        trashClearConfirm: 'Empty now',
        vaultMoveTo: 'Move to…',
        vaultMoveRoot: '素材 library root',
        vaultMoveHere: '(current location)',

        // ── [Tree sorting] ──
        vaultSort: 'Sort',
        vaultSortName: 'By name',
        vaultSortDate: 'By modified',
        vaultSortSize: 'By size',
        vaultSortClear: 'Clear manual order',
        vaultSortTitle: 'Change how the file tree is sorted',
        vaultFolderHint: 'This is a folder. Click the title to rename, or use the context menu; pick a file in the list on the left to read it.',
        vaultMoved: 'Moved',
        vaultDeleteDirWarn: 'everything inside will be moved to trash too',
        vaultFormatBoldSample: 'bold text',
        vaultFormatCodeSample: 'code',
        mdCtxParagraph: 'Body',
        mdCtxHeading: 'Heading',
        mdCtxBold: 'Bold',
        mdCtxItalic: 'Italic',
        mdCtxCode: 'Inline code',
        mdCtxQuote: 'Quote',
        mdCtxBullet: 'Bullet list',
        mdCtxTodo: 'To-do',
        mdCtxHr: 'Divider',
        mdCtxCopy: 'Copy',
        mdCtxPaste: 'Paste plain text',
        mdCtxPasteRich: 'Paste with formatting',
        mdCtxPasteImage: 'Paste image',
        mdCtxNoImageInClipboard: 'No image in clipboard',
        mdCtxClipboardDenied: 'Cannot read clipboard',
        mdCtxFormat: 'Formatting',
        mdCtxInsertEdit: 'Insert & Edit',
        mdCtxInsertImage: 'Insert image',
        mdCtxImgCopy: 'Copy image',
        mdCtxImgDelete: 'Delete image',
        assistPresetToolsEmpty: 'No preset skills configured yet',
        mdCtxItalicSample: 'italic text',
        // ── [t7 视觉主题] ──
        readerBg: 'Background',
        readerBgAuto: 'Default',
        readerBgWhite: 'Pure white',
        readerBgCream: 'Cream paper',
        readerBgGreen: 'Soft green',
        readerBgDark: 'Night dark',
        readerSettingsFailed: 'Reading preferences could not be saved; defaults return next time',
        // ── [t5 划线标注] ──
        // ── [t8 章节导航] ──
        tocPanel: 'Contents',
        tocParseFailed: 'Failed to parse chapters from this e-book',
        tocJumpTo: 'Click to jump to this chapter',
        // ── [t4 阅读排版] ──
        readerFont: 'Body font',
        readerFontAuto: 'Theme default',
        readerFontYahei: 'Microsoft YaHei',
        readerFontNoto: 'Noto Sans SC',
        readerFontSong: 'SimSun',
        readerFontHei: 'Heiti',
        readerFontKai: 'Kaiti',
        readerFontFang: 'FangSong',
        readerZoom: 'Font size',
        readerLine: 'Line height',
        vaultReload: 'Reload',
        vaultNewFile: 'New file',
        vaultNewMd: 'New .md file',
        vaultNewDir: 'New folder',
        vaultDelete: 'Delete',
        vaultSaving: 'Saving…',
        vaultSaveFailed: 'Save failed',
        vaultSaved: 'Saved',
        // ── [Workbench ↔ Session] ──
        assistUnbound: 'Not bound',
        assistIdle: 'Idle',
        assistRunning: 'Running',
        assistOpen: 'Open session',
        assistSessionMenu: 'Session',
        assistOpenFull: 'Open full session',
        assistCollapse: 'Collapse sidebar',
        assistFold: 'Fold assistant',
        assistUnfold: 'Unfold assistant',
        assistYou: 'You',
        assistAi: 'Assistant',
        assistHistoryLoading: 'Loading conversation…',
        assistHistoryEmpty: 'No messages yet. Ask something, or use "Session" above.',
        assistHistoryMore: 'Showing the latest 80 messages. Open the session for older ones.',
        assistExpand: 'Expand sidebar',
        assistNew: 'New session',
        assistConfirmNew: 'New session?',
        assistConfirmArchive: 'Archive?',
        assistSend: 'Send',
        assistNoService: 'No session service here; cannot send',
        assistCreateSession: 'New session',
        assistDeleteSession: 'Archive',
        assistDeleting: 'Archiving…',
        assistSendFailed: 'Send failed: ',
        assistNeedWorkspace: 'Pick a workspace folder from the top bar first; this workbench needs one to hold a session',
        assistNeedProject: 'Select or create a writing project on the left first; each project has its own assistant session',
        assistThinking: 'Thinking…',
        assistToolRunning: 'Running tool: ',
        assistWriting: 'Writing reply…',
        assistMention: 'Mention file (@)',
        assistMentionEmpty: 'No files to mention',
        assistApplyInsert: 'Insert',
        assistApplyAppend: 'Append',
        assistApplyReplace: 'Replace',
        assistApplyCopied: 'Copied',
        assistApplied: 'Applied to draft',
        assistNeedSelection: 'Select text in the editor first',
        assistDiskSynced: 'Updated by assistant',
        assistAbort: 'Stop generating',
        assistAborted: 'Stopped',
        assistAbortFailed: 'Stop failed: ',
        assistApplyAppendTip: 'Append this reply to the end of the open document (Ctrl+Z to undo)',
        assistApplyNoDocTip: 'Open an editable file on the left first',
        assistCopyTip: 'Copy plain text to clipboard',
        assistCtxCurrent: 'Context: ',
        assistCtxProjectOnly: 'Project: ',
        assistCtxNone: 'No file selected (open a file on the left to attach context)',
        assistCtxDirty: 'unsaved',
        assistPresetFallback: 'Default preset',
        writeQuickContinue: 'Continue',
        writeQuickDialog: 'Polish dialogue',
        writeQuickSetting: 'Check lore',
        writeQuickOutline: 'Chapter outline',
        copyQuickRewrite: 'Rewrite',
        copyQuickCompress: 'Tighten',
        copyQuickTitles: '5 titles',
        copyQuickWechat: 'WeChat format',
        assistModel: 'Model',
        assistModelPick: 'Select model',
        assistSkill: 'Pick skill',
        assistSkillSelect: 'Pick a skill',
        assistSkillSearch: 'Search skills',
        assistSkillManage: 'Manage skills…',
        assistSkillNoMatch: 'No matching skills',
        assistSkillEmpty: 'No skills',
        assistModelLoading: 'Loading models…',
        assistModelEmpty: 'No models available',
        assistModelFailed: 'Model switch failed: ',
        wsPickManual: 'Choose folder…',
        vaultConflict: 'File changed outside; reloaded latest',
        vaultUnsupported: 'This file type is not editable here',
        vaultMediaVideo: 'Video',
        vaultMediaAudio: 'Audio',
        vaultMediaHint: 'Video and audio do not play in the page. Use the button below to open them in your system player.',
        vaultMediaOpen: 'Open in system player',
        vaultMediaOpened: 'Handed to the system player',
        vaultMediaFailed: 'Could not open: ',
        vaultEmptyDir: 'This folder is empty',
        vaultSelectFirst: 'Pick a file on the left',
        ok: 'OK',
        vaultEmptySub: 'The left column lists every file in the library. Open a .md to read or edit it here.',
        vaultLibEmpty: 'This library is empty',
        vaultLibFixed: '素材 / 文案 / 写作 are fixed libraries and cannot be removed or renamed',
        vaultNamePlaceholder: 'Name',
        vaultNamePrompt: 'Enter a title',
        vaultNamePromptHint: 'Nothing is created without a name',
        imagePasteFailed: 'Could not paste the image: ',
        vaultConfirmDelete: 'Confirm delete',
        modeEdit: 'Edit',
        readOnlyBadge: 'Read-only',
        readOnlyBadgeTip: 'Read-only format — you can read it but not edit it',
        // ── [全文搜索] ──
        docFind: 'Find in this document',
        readerFoldAll: 'Collapse all headings',
        readerUnfoldAll: 'Expand all headings',
        search: 'Search all notes',
        cancel: 'Cancel',
        confirm: 'Confirm',
        assistPresetTools: 'Preset skills',
        assistHistoryLabel: 'Past sessions',
        assistHistoryCurrent: 'Active',
        assistHistoryEmpty: 'No other sessions',
        assistPresetToolsHint: 'Shortcut for skills mounted on this lead agent (inserts /skill-name)',
        copyQuickDeslop: 'De-AI polish',
        copyQuickAnalyze: 'Analyze story',
        writeQuickDeslop: 'De-AI polish',
        saving: 'Saving…',
        saved: 'Saved',
        loading: 'Loading…',
        copy: 'Copy',
        copied: 'Copied',
        todo: 'To-do',
        // ── [Copy desk · layout placeholder] ──
        copySearch: 'Search drafts',
        copyStatusPrefix: 'Status: ',
        copyWordUnit: 'chars',
        copyMinutesPrefix: '~',
        copyMinutesUnit: ' min',
        copyTbRewrite: 'Rewrite',
        copyTbCompress: 'Tighten',
        copyTbCopyMp: 'Copy WeChat format',
        copyParaUnit: 'paragraphs',
        copyReadTime: 'Reading time',
        copySavedAt: 'Autosaved at ',
        copyAssistant: 'Copy assistant',
        copyAssistantInput: 'Say something, or paste a draft…',
        vaultAssistant: 'Material assistant',
        vaultAssistantInput: 'Generate assets, search web/browser, or organize materials…',
        copyEmptyDir: 'No "文案" folder in this library yet',
        copyEmptyDirSub: 'Create a draft, or add a "文案" folder with .md files to the library root',
        copyEmptyList: 'No drafts found',
        copyPickFirst: 'Pick a draft on the left',
        copyPickFirstSub: 'Pick any draft in the tree on the left to keep writing, or create a new one.',
        searchClear: 'Clear search',
        copyNoMatch: 'No matching drafts',
        copyAll: 'All',
        copyUntitled: 'Untitled draft',
        copyWordUnitShort: 'chars',
        copyNewDraft: 'New draft',
        copyDrafts: 'Drafts',
        copyNewDraftName: 'New draft',
        copyNewGroup: 'New group',
        panelHide: 'Hide list',
        panelShow: 'Show list',
        copyLoadFailed: 'Failed to load draft: ',
        copyNoMetaHint: 'This draft has no metadata; status shows as Draft',
        copyStatusDraft: 'Draft',
        copyStatusDoing: 'In progress',
        copyStatusReady: 'Ready',
        copyStatusDone: 'Published',
        copyStatusArchived: 'Archived',
        copyDirty: 'Unsaved',
        copySaved: 'Saved',
        copySaving: 'Saving…',
        copySaveFailed: 'Save failed: ',
        copyBold: 'Bold',
        copyH2: 'Heading 2',
        copyList: 'List',
        copyQuote: 'Quote',
        copyImage: 'Insert image',
        copyNoSelection: 'Select some text first',
        copySendToAssist: 'Sent to assistant',
        copyNeedSession: 'Send one message in the assistant panel first',
        copyCopiedMp: 'Copied in WeChat format',
        copyCopyFailed: 'Copy failed',
        copyRewritePrompt: 'Rewrite the passage below, keeping the meaning, make it flow better (reply with the rewritten text only):',
        copyCompressPrompt: 'Tighten the passage below, remove redundancy without losing meaning (reply with the result only):',
        copyRestore: 'Undo',
        copyAiWorking: 'Waiting for assistant…',
        copyAiDone: 'Text replaced',
        copyAiEmpty: 'The assistant produced no text; nothing changed',
        copyAiTimeout: 'Timed out after 2 minutes — the reply may still be in the session',
        copyAiFailed: 'AI request failed: ',
        copyConfirmWhole: 'Nothing is selected, so the whole draft ({n} chars) will be sent. Continue?',
        wsPickHint: 'Paste a folder path to use as the workbench area (shared by all four boards):',        // ── [Library three columns] ──
        vaultFootWords: 'chars',
        vaultFootPara: 'paragraphs',
        // ── [Writing desk · layout placeholder] ──
        writeSearch: 'Search chapters, characters, settings…',
        writeLoading: 'Loading projects…',
        writeNoDir: 'No "写作" folder in this library yet',
        writeNoDirSub: 'Create a project — it sets up 项目.md plus the 正文 / 人物 / 地点 / 情节线 folders',
        writeNoProject: 'No projects yet',
        writeNewProject: 'New project',
        /* 项目删除（2026-11-18） */
        writeDeleteConfirm: 'Delete project',
        writeDeleteConfirmSub: 'The whole project folder will be moved to trash and can be restored.',
        writeProjectDeleted: 'Project moved to trash',
        writeDeleteFailed: 'Delete failed: ', 
        writeNewProjectPrompt: 'Project name:',
        writeNewProjectDefault: 'Untitled project',
        /* Structure editing: rename / add / delete (2026-11-18) */
        writeRenameProject: 'Rename project',
        writeRenameVolume: 'Rename volume',
        writeRenameChapter: 'Rename chapter',
        writeNewVolume: 'New volume',
        writeNewChapter: 'New chapter',
        writeProjectNamePrompt: 'Book title',
        writeVolumeNamePrompt: 'Volume name',
        writeChapterNamePrompt: 'Chapter name',
        writeNewVolumeDefault: 'New volume',
        writeNewChapterDefault: 'New chapter',
        writeNameRequired: 'Name cannot be empty',
        writeProjectRenamed: 'Title changed',
        writeVolumeAdded: 'Volume added',
        writeVolumeRenamed: 'Volume renamed',
        writeVolumeDeleted: 'Volume moved to trash',
        writeChapterAdded: 'Chapter added',
        writeChapterRenamed: 'Chapter renamed',
        writeChapterDeleted: 'Chapter moved to trash',
        writeDeleteVolumeConfirm: 'Delete this volume?',
        writeDeleteVolumeSub: 'All chapters and body files in it will be moved to trash.',
        writeDeleteChapterConfirm: 'Delete this chapter?',
        writeDeleteChapterSub: 'Its body file will be moved to trash and can be restored.',
        writeAddVolumeTip: 'Append a volume',
        writeAddChapterTip: 'Add a chapter to this volume',
        writeAddSettingKindTip: 'New setting category',
        writeRenameSettingKind: 'Rename category',
        writeRenameSettingKindPrompt: 'Category name',
        writeSettingKindDefault: 'New category',
        writeSettingKindAdded: 'Setting category added',
        writeSettingKindRenamed: 'Category renamed',
        writeSettingKindDeleted: 'Category moved to trash',
        writeDeleteSettingKindConfirm: 'Delete this setting category?',
        writeDeleteSettingKindSub: 'This page will be moved to trash and can be restored.',
        writeCharacters: 'Characters',
        writeAddCharacterTip: 'New character',
        writeCharacterDefault: 'New character',
        writeCharacterAdded: 'Character added',
        writeCharacterNamePrompt: 'Character name',
        writeRenameCharacter: 'Rename character',
        writeCharacterRenamed: 'Character renamed',
        writeCharacterDeleted: 'Character moved to trash',
        writeDeleteCharacterConfirm: 'Delete this character?',
        writeDeleteCharacterSub: 'This page will be moved to trash and can be restored.',
        writeProjectCreated: 'Project created',
        writeProjects: 'Projects',
        writeLoadFailed: 'Load failed: ',
        writeSaveFailed: 'Save failed: ',
        writeLoadingProject: 'Opening project…',
        writeUntitledVolume: 'Untitled volume',
        writeUntitledChapter: 'Untitled chapter',
        writeNoBodyYet: 'No body text yet — click to start writing',
        writeAttachFailed: 'Could not create the body file: ',
        writePickChapter: 'Pick a chapter on the left',
        writePickProject: 'Pick a project on the left',
        writePickChapterSub: 'Select a chapter to read or edit its text here',
        writeDirty: 'Unsaved',
        writeSaving: 'Saving…',
        writeNoStructure: 'No volume/chapter structure in 项目.md yet',
        writeClose: 'Close',
        writeNoBody: 'This chapter has no text yet — write a little first',
        writeSentToAssist: 'Sent to assistant',
        writePromptContinue: 'Continue the passage below, keeping the voice and the characters (reply with only the continuation):',
        writePromptDialog: 'Polish the dialogue below so each character sounds like themselves (reply with the text only):',
        writePromptOutline: 'Here is my volume/chapter structure. Review the pacing and where foreshadowing lands (no rewriting):',
        writeAiWorking: 'Waiting for assistant…',
        writeAiDone: 'Written back to the draft',
        writeAiEmpty: 'The assistant produced no text; nothing changed',
        writeAiTimeout: 'Timed out after 2 minutes — the reply may still be in the session',
        writeAiFailed: 'AI request failed: ',
        writeConfirmWhole: 'Nothing is selected, so the whole text ({n} chars) will be sent. Continue?',
        writeVol1: 'Vol. I · Rising Tide',
        writeVol1Count: '8 ch.',
        writeVol2: 'Vol. II · Ebb Tide',
        writeVol2Count: 'Unscheduled',
        writeCh1: 'Before the tide',
        writeCh2: 'The letter’s sign-off',
        writeCh3: 'That rain on the old pier',
        writeCh4: '(to be drafted)',
        writeBodyGroup: 'Body',
        writeSettings: 'Setting',
        writeSettingCount: '4',
        writeSetChars: 'Character sheets',
        writeSetCharsSub: '7 characters · updated 3 days ago',
        writeSetMap: 'Fog Harbour map & timeline',
        writeSetMapSub: 'revised 3 days ago',
        writeSetHooks: 'Foreshadowing list',
        writeSetHooksSub: '5 unresolved',
        writeDocTitle: 'Chapter 3 · That rain on the old pier',
        writePillBook: 'Novel · Vol. I',
        writePillPov: 'POV: Lin Yan',
        writePillWords: '1,940 / 2,500 chars',
        writePillStatus: 'Draft',
        writeTbBody: 'Body',
        writeTbQuote: 'Quote block',
        writeTbContinue: 'Continue',
        writeTbDialog: 'Polish dialogue',
        writeTbOutline: 'Outline grid',
        writeP1: 'The rain had started at dusk. Lin Yan stood under the shed on the old pier, watching the water break into a fine skin of white points.',
        writeP2: 'He pushed his hands into his coat pockets; his fingertips found the corner of the letter — worn soft from being touched.',
        writeP3: '“So you came.”',
        writeP4: 'The voice came from behind him. He did not turn, because he had known all along who it was.',
        writeP5: 'Every seven seconds the lighthouse beam swept the water, stretching their two shadows and taking them back.',
        writeP6: 'Shen Xu walked over and pushed his hands into his pockets too. They just stood there, neither speaking first.',
        writeP7: '“The boat sank long ago,” Lin Yan said.',
        writeP8: '“The people didn’t.”',
        writeP9: 'The rain suddenly got heavier, drumming on the shed roof like gravel thrown from above.',
        writeP10: 'He thought of the year he was seventeen, and rain like this. Back then he believed that if he ran fast enough, nothing would ever catch him.',
        writeP11: '“Before my mother went,” he finally began, “she kept saying a name. Not mine.”',
        writeP12: 'Shen Xu said nothing; he only reached for his matches. The wind was too strong — three tries before one caught.',
        writeWordUnit: 'chars',
        writeFootParas: 'Paragraphs',
        writeSaved: 'Saved',
        writeAssistant: 'Writing assistant',
        writeTask1: 'Rewrite the opening rain scene along the emotional curve',
        writeTask2: 'Continuing dialogue…',
        writeTask3: 'Check whether the lighthouse position contradicts itself',
        writeInput: 'Ask the assistant to keep writing, or what to change…',
      },
    }

    // ── 小工具 ───────────────────────────────────────────────────────────────

    function messageOf(error) {
      return error && typeof error.message === 'string' ? error.message : String(error)
    }

    /**
     * 库内相对路径 → 绝对路径（Windows 反斜杠）。
     *
     * 复制路径的入口统一走它：三个板块的右键菜单都只拿到「相对库根的路径」
     * （例如 素材/图片/a.png、写作/小说/正文/第一卷/0001-第一章.md），
     * 库根在各自的 Board 里，所以这里只做拼接，不碰 DOM。
     */
    /* 只读标记（2026-11-23 大王要求）：只读文件在标题行右侧标一下。
       原来是「阅读 / 编辑」两个按钮，单模式化后按钮没了，但「这份不能改」仍要说清楚，
       所以留一个静态胶囊 —— 外形照旧的 vp-modebtn，内容换成锁图标 + 「只读」。 */
    function ReadOnlyBadge(props) {
      return h(
        'span',
        { className: 'vp-readonly', title: props.t('readOnlyBadgeTip') },
        h(BoardIcon, { name: 'lock', className: 'wb-ic-xs' }),
        h('span', null, props.t('readOnlyBadge')),
      )
    }

    function absolutePathOf(root, relPath) {
      const base = typeof root === 'string' ? root.replace(/[\\/]+$/, '') : ''
      const relative = String(relPath === undefined || relPath === null ? '' : relPath).replaceAll('/', '\\')
      return base === '' ? relative : `${base}\\${relative}`
    }

    /** 复制文本：优先标准剪贴板 API，失败退回老式 execCommand。 */
    async function writeClipboard(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        /* 需要用户手势或被拒绝时，走下面的兜底 */
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.top = '-1000px'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        return ok
      } catch {
        return false
      }
    }

    /**
     * 在系统资源管理器里打开「某个库内路径」所在的目录（2026-11-24 大王要求）。
     *
     * 入口从顶栏挪进三个板块的左栏右键菜单后，这个函数只做一件事：
     * 把相对路径原样交给 Host 的 /open —— 它自己 stat，是文件就开它所在目录。
     * 第一级失败（路径被外部删了、目录不存在）退到库根再试一次，
     * 免得用户右击一个还没正文文件的章时点了完全没反应。
     */
    async function openFolderAt(relPath) {
      const picked = typeof relPath === 'string' ? relPath.trim().replaceAll('\\', '/') : ''
      const candidates = picked !== '' ? [picked, ''] : ['']
      for (const candidate of candidates) {
        try {
          await vaultApiPost('/open', { path: candidate })
          return true
        } catch {
          /* 这一级不存在，试下一级 */
        }
      }
      return false
    }

    /** 把文件/文件夹复制到系统剪贴板（同资源管理器复制）。 */
    async function copyFileToSystemClipboard(relPath) {
      const picked = typeof relPath === 'string' ? relPath.trim().replaceAll('\\', '/') : ''
      if (picked === '') return false
      await vaultApiPost('/copy-file', { path: picked })
      return true
    }

    /** 剪贴板 HTML → 干净 Markdown（带格式粘贴，保持 draft 永远为纯 Markdown）。 */
    function clipboardHtmlToMd(html) {
      const raw = String(html || '').trim()
      if (raw === '') return ''
      if (typeof DOMParser !== 'function') {
        return raw.replace(/<[^>]+>/g, '').replace(/\r\n?/g, '\n').trim()
      }
      const doc = new DOMParser().parseFromString(raw, 'text/html')
      const root = doc && doc.body
      if (!root) return ''
      const SKIP = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'NOSCRIPT', 'XML', 'HEAD'])
      const wrapInline = (text, mark) => {
        if (!text || text.trim() === '') return text || ''
        const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)
        return m[1] + mark + m[2] + mark + m[3]
      }
      const walk = (node, ctx) => {
        if (!node) return ''
        if (node.nodeType === 3) {
          const v = String(node.nodeValue || '').replace(/\u00a0/g, ' ')
          return ctx.pre ? v : v.replace(/[ \t\r\n]+/g, ' ')
        }
        if (node.nodeType !== 1) return ''
        const tag = String(node.tagName || '').toUpperCase()
        if (SKIP.has(tag)) return ''
        if (tag === 'BR') return '\n'
        if (tag === 'HR') return '\n\n---\n\n'
        if (tag === 'IMG') {
          const src = (node.getAttribute('src') || '').trim()
          if (src === '' || (/^data:/i.test(src) && src.length > 200)) return ''
          const alt = (node.getAttribute('alt') || '').replace(/[\[\]]/g, '')
          return '\n![' + alt + '](' + src + ')\n'
        }
        if (tag === 'PRE') {
          const code = String(node.textContent || '').replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
          return code === '' ? '' : '\n\n```\n' + code + '\n```\n\n'
        }
        const inner = (nextCtx) => {
          let out = ''
          for (const ch of node.childNodes) out += walk(ch, nextCtx || ctx)
          return out
        }
        if (tag === 'CODE') {
          const t = String(node.textContent || '').replace(/\u00a0/g, ' ')
          return t.trim() === '' ? '' : '`' + t.replace(/`/g, "'") + '`'
        }
        if (tag === 'STRONG' || tag === 'B') return wrapInline(inner(), '**')
        if (tag === 'EM' || tag === 'I') return wrapInline(inner(), '*')
        if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') return wrapInline(inner(), '~~')
        if (tag === 'A') {
          const href = (node.getAttribute('href') || '').trim()
          const label = inner().trim()
          if (href === '' || !/^(https?:|mailto:)/i.test(href)) return label
          return label === '' || label === href ? href : '[' + label + '](' + href + ')'
        }
        const hMatch = /^H([1-6])$/.exec(tag)
        if (hMatch) {
          const body = inner().replace(/\n+/g, ' ').trim()
          return body === '' ? '' : '\n\n' + '#'.repeat(Number(hMatch[1])) + ' ' + body + '\n\n'
        }
        if (tag === 'BLOCKQUOTE') {
          const body = inner().trim()
          if (body === '') return ''
          return '\n\n' + body.split('\n').map((l) => '> ' + l.trimStart()).join('\n') + '\n\n'
        }
        if (tag === 'UL' || tag === 'OL') {
          let idx = 0, out = ''
          for (const ch of node.childNodes) {
            if (ch.nodeType !== 1 || String(ch.tagName || '').toUpperCase() !== 'LI') continue
            idx += 1
            const indent = '  '.repeat(ctx.listDepth)
            const cb = ch.querySelector('input[type="checkbox"]')
            const marker = cb ? (cb.checked ? '- [x] ' : '- [ ] ') : (tag === 'OL' ? idx + '. ' : '- ')
            const liText = walk(ch, { ...ctx, listDepth: ctx.listDepth + 1 }).trim()
            if (liText !== '') out += indent + marker + liText.replace(/\n+/g, '\n' + indent + '  ') + '\n'
          }
          return out === '' ? '' : (ctx.listDepth === 0 ? '\n\n' + out + '\n' : '\n' + out)
        }
        if (tag === 'TABLE') {
          const trs = Array.from(node.querySelectorAll('tr'))
          if (trs.length === 0) return ''
          const rows = trs.map((tr) => Array.from(tr.children).map((c) => walk(c, ctx).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim()))
          const cols = Math.max(1, ...rows.map((r) => r.length))
          const padRow = (r) => '| ' + Array.from({ length: cols }, (_, i) => r[i] || '').join(' | ') + ' |'
          const sepRow = '| ' + Array.from({ length: cols }, () => '---').join(' | ') + ' |'
          const mdRows = [padRow(rows[0]), sepRow, ...rows.slice(1).map(padRow)]
          return '\n\n' + mdRows.join('\n') + '\n\n'
        }
        let content = inner()
        if (tag === 'SPAN' && node.style) {
          const fw = String(node.style.fontWeight || '').toLowerCase()
          if (fw === 'bold' || Number(fw) >= 600) content = wrapInline(content, '**')
          if (String(node.style.fontStyle || '').toLowerCase() === 'italic') content = wrapInline(content, '*')
          if (String(node.style.textDecoration || '').toLowerCase().includes('line-through')) content = wrapInline(content, '~~')
        }
        if (tag === 'P') {
          const trimmed = content.trim()
          return trimmed === '' ? '' : '\n\n' + trimmed + '\n\n'
        }
        if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'HEADER' || tag === 'FOOTER') {
          const trimmed = content.trim()
          return trimmed === '' ? '' : '\n' + trimmed + '\n'
        }
        return content
      }
      return walk(root, { pre: false, listDepth: 0 })
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    }

    /** 写作区上次打开的项目持久化（按库根隔离，刷新/重启后默认加载上次项目）。 */
    const LAST_WRITE_PROJ_KEY = 'dsh-notes:lastWriteProjects'
    function normRootKey(r) { return typeof r === 'string' ? r.trim().replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() : '' }
    function readLastWriteProject(root) {
      const key = normRootKey(root)
      if (key === '') return ''
      try {
        if (typeof window === 'undefined' || !window.localStorage) return ''
        const map = JSON.parse(window.localStorage.getItem(LAST_WRITE_PROJ_KEY) || '{}')
        return map && typeof map[key] === 'string' ? map[key] : ''
      } catch { return '' }
    }
    function saveLastWriteProject(root, projPath) {
      const key = normRootKey(root)
      if (key === '' || typeof projPath !== 'string' || projPath === '') return
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        const map = JSON.parse(window.localStorage.getItem(LAST_WRITE_PROJ_KEY) || '{}')
        const next = map && typeof map === 'object' && !Array.isArray(map) ? { ...map } : {}
        next[key] = projPath
        window.localStorage.setItem(LAST_WRITE_PROJ_KEY, JSON.stringify(next))
      } catch {}
    }
    function clearLastWriteProject(root, projPath) {
      const key = normRootKey(root)
      if (key === '') return
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        const map = JSON.parse(window.localStorage.getItem(LAST_WRITE_PROJ_KEY) || '{}')
        if (!map || typeof map !== 'object' || Array.isArray(map)) return
        if (projPath && map[key] !== projPath) return
        delete map[key]
        window.localStorage.setItem(LAST_WRITE_PROJ_KEY, JSON.stringify(map))
      } catch {}
    }

    // ── 统一确认弹层（替代原生阻塞式确认框） ──────────────────────────────────
    let _confirmListener = null
    const _confirmQueue = []

    function confirmDialog(message, opts) {
      const text = typeof message === 'string' ? message : String(message || '')
      if (typeof _confirmListener !== 'function') {
        return Promise.resolve(true)
      }
      return new Promise((resolve) => {
        _confirmQueue.push({
          message: text,
          danger: opts && opts.danger === true,
          confirmLabel: opts && typeof opts.confirmLabel === 'string' ? opts.confirmLabel : '',
          cancelLabel: opts && typeof opts.cancelLabel === 'string' ? opts.cancelLabel : '',
          resolve,
        })
        if (_confirmQueue.length === 1) _confirmListener(_confirmQueue[0])
      })
    }

    function ConfirmModal(props) {
      const t = props.t
      const [active, setActive] = useState(null)
      useEffect(() => {
        const listener = (item) => setActive(item)
        _confirmListener = listener
        if (_confirmQueue.length > 0) setActive(_confirmQueue[0])
        return () => {
          if (_confirmListener === listener) _confirmListener = null
        }
      }, [])

      const finish = (ok) => {
        const current = _confirmQueue.shift()
        if (current) current.resolve(ok)
        setActive(_confirmQueue.length > 0 ? _confirmQueue[0] : null)
      }

      useEffect(() => {
        if (!active) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            finish(false)
          } else if (event.key === 'Enter') {
            event.preventDefault()
            finish(true)
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [active])

      if (!active) return null
      const lines = active.message.split('\n')
      return h(
        'div',
        {
          className: 'wb-confirm-backdrop',
          role: 'dialog',
          'aria-modal': 'true',
          onClick: (event) => {
            if (event.target === event.currentTarget) finish(false)
          },
        },
        h(
          'div',
          { className: 'wb-confirm-card' },
          h(
            'div',
            { className: 'wb-confirm-msg' },
            lines.map((line, i) =>
              h('div', { key: i, className: i === 0 ? 'wb-confirm-title' : 'wb-confirm-sub' }, line),
            ),
          ),
          h(
            'div',
            { className: 'wb-confirm-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'wb-confirm-btn',
                onClick: () => finish(false),
              },
              active.cancelLabel || t('cancel'),
            ),
            h(
              'button',
              {
                type: 'button',
                autoFocus: true,
                className: active.danger ? 'wb-confirm-btn wb-confirm-btn-danger' : 'wb-confirm-btn wb-confirm-btn-primary',
                onClick: () => finish(true),
              },
              active.confirmLabel || t('confirm'),
            ),
          ),
        ),
      )
    }

    // ── 共用编辑器 DOM 读写工具与宿主组件（素材/文案/写作三区共用） ─────────────
    function editorToText(node) {
      if (!node) return ''
      let out = ''
      const walk = (parent) => {
        for (const child of parent.childNodes) {
          if (child.nodeType === 3) out += child.nodeValue
          else if (child.nodeName === 'BR') out += '\n'
          else if (child.nodeName === 'DIV' || child.nodeName === 'P') {
            if (out !== '' && !out.endsWith('\n')) out += '\n'
            walk(child)
            if (!out.endsWith('\n')) out += '\n'
          } else walk(child)
        }
      }
      walk(node)
      return out.replaceAll('\u00a0', ' ')
    }

    function readSelectionIn(node) {
      if (!node) return null
      if (node.querySelector('.md-line') !== null) return mdSelectionGlobal(node)
      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      if (!selection || selection.rangeCount === 0) return null
      const range = selection.getRangeAt(0)
      if (!node.contains(range.startContainer) || !node.contains(range.endContainer)) return null
      const probe = document.createRange()
      probe.setStart(node, 0)
      probe.setEnd(range.startContainer, range.startOffset)
      const start = probe.toString().replaceAll('\u00a0', ' ').length
      probe.setEnd(range.endContainer, range.endOffset)
      const end = probe.toString().replaceAll('\u00a0', ' ').length
      return { start: Math.min(start, end), end: Math.max(start, end) }
    }

    function setCaretIn(node, offset, draft) {
      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      if (!selection || !node) return
      if (node.querySelector('.md-line') !== null) {
        const spot = mdSpotOfGlobal(draft, offset)
        mdPlaceCaret(node, spot.line, spot.offset)
        return
      }
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      let remaining = Math.max(0, offset)
      let target = null
      let cursor = 0
      while (walker.nextNode()) {
        const current = walker.currentNode
        const length = current.nodeValue.replaceAll('\u00a0', ' ').length
        if (remaining <= length) {
          target = current
          cursor = remaining
          remaining = 0
          break
        }
        remaining -= length
      }
      const range = document.createRange()
      if (target) range.setStart(target, Math.min(cursor, target.nodeValue.length))
      else {
        range.selectNodeContents(node)
        range.collapse(false)
      }
      selection.removeAllRanges()
      selection.addRange(range)
    }

    function MdEditorSurface(props) {
      const { editorRef, echoRef, draft, mdPreview, className, ariaLabel, onAfterBlur } = props
      const attrs = {
        ref: (node) => {
          editorRef.current = node
          if (!node) return
          if (node.getAttribute('data-composing') === 'true') return
          if (editorToText(node) === draft) {
            if (echoRef) echoRef.current = draft
            return
          }
          if (echoRef) echoRef.current = draft
          mdPreview.sync()
        },
        className,
        contentEditable: true,
        suppressContentEditableWarning: true,
        spellCheck: false,
        role: 'textbox',
        'aria-multiline': true,
        ...mdPreview.props,
        onBlur: () => {
          mdPreview.props.onBlur()
          if (typeof onAfterBlur === 'function') onAfterBlur()
        },
      }
      if (typeof ariaLabel === 'string' && ariaLabel !== '') attrs['aria-label'] = ariaLabel
      return h('div', attrs)
    }

    // ── 数据访问 ─────────────────────────────────────────────────────────────

    // ── 图标 ─────────────────────────────────────────────────────────────────

    // ── 便签页 ───────────────────────────────────────────────────────────────

    // ── 笔记库组件（同一包里的第二个组件） ───────────────────────────────────

    const VAULT_API = '/dsh-notes/vault'

    async function vaultApiGet(route) {
      const response = await fetch(`${VAULT_API}${route}`, { credentials: 'same-origin', cache: 'no-store' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error((data && data.error) || `HTTP ${response.status}`)
      return data
    }

    async function vaultApiPost(route, body, method) {
      const response = await fetch(`${VAULT_API}${route}`, {
        method: method || 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error((data && data.error) || `HTTP ${response.status}`)
      return data
    }

    /**
     * 离开时立即落盘（2026-11-19 大王要求）。
     *
     * 背景：改文字只改内存 draft，停手 600ms（素材区）/1.2s（文案区、写作区）才写盘。
     * 如果改完立刻切走、关标签、手机上划掉页面，定时器还没烧到，改动就丢了。
     * 这里在三种「要离开」的时刻补一次写盘：
     *   · pagehide        —— 关标签 / 刷新 / 前进后退
     *   · visibilitychange 变 hidden —— 手机上切 App、划到后台（页面可能被系统杀掉）
     *   · 组件卸载（含切到工作台外的会话页）—— 卸载时补最后一次
     *
     * flush 每次都从 ref 里取最新的那份闭包，所以读得到最新的 draft。
     * 落盘失败不弹错：定时器还在就还会再试；真的丢了也不该在切页面时糊用户一脸。
     */
    function useFlushOnLeave(flush) {
      const flushRef = useRef(flush)
      flushRef.current = flush
      useEffect(() => {
        const run = () => {
          if (typeof flushRef.current !== 'function') return
          try {
            flushRef.current()
          } catch (err) {
            /* 落盘失败静默 */
          }
        }
        const onVisibility = () => {
          if (document.visibilityState === 'hidden') run()
        }
        window.addEventListener('pagehide', run)
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          window.removeEventListener('pagehide', run)
          document.removeEventListener('visibilitychange', onVisibility)
          run()
        }
      }, [])
    }

    /**
     * 简单等待（轮询用）。
     *
     * 必须在 factory 顶层 —— assistantApi 和各个组件都要用。
     * （2026-11-18：一开始误放进 assistantApi 内部，组件里调就报
     *   「sleepMs is not defined」）
     */
    /**
     * 把一个技能插进草稿最前面（照抄 dsh-skill-workshop/client.js:2292）。
     * 已经有这个 token 就不重复插。
     */
    function draftWithSkill(draft, name) {
      const token = '/' + name
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp('(^|\\s)' + escaped + '(\\s|$)').test(draft)) return draft
      const rest = String(draft).trimStart()
      return rest === '' ? token + ' ' : token + ' ' + rest
    }

    const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 板块状态记忆（2026-11-18 需求5；2026-11-19 扩到「切到工作台外」）。
 *
 * 大王要求：切板块/切页面再回来，要回到退出时的界面（选中的文件、
 * 展开的文件夹、滚动位置、阅读还是编辑，都在）；
 * 但 F5 刷新或重启 DSH 要回到默认。
 * 所以存内存 —— 不放 sessionStorage（那个刷新不丢）。
 *
 * workbench 段：顶栏当前板块（tab）与「访问过哪些板块」（mounted）。
 * 主面板 main 是 keyed slot，切到会话页时整个工作台被卸载，
 * 这两个 state 原来随之丢掉 → 切回来总是落在素材区、且之前打开的
 * 文案区/写作区被卸载（稿子与草稿一起没了）。
 */
const BOARD_MEMO = { vault: {}, copy: {}, write: {}, workbench: {} }

/** 从内存恢复顶栏板块；不认识的值退回素材区。 */
const memoOfTab = () => {
  const value = BOARD_MEMO.workbench.tab
  return typeof value === 'string' && value !== '' ? value : 'vault'
}

/** 从内存恢复「访问过的板块」集合；没有就只认素材区。 */
const memoOfMounted = () => {
  const value = BOARD_MEMO.workbench.mounted
  return value !== null && typeof value === 'object' ? value : { vault: true }
}

/**
 * 记住 / 还原正文的滚动位置（2026-11-19 大王要求「切页面回来还停在原处」）。
 *
 * scroll 不冒泡，但捕获阶段能收到 —— 挂 document 捕获即可，
 * 不必给三个板块各找一个根节点 ref（素材区 embedded 时返回 Fragment，没有根）。
 * selector 自带板块前缀（.vp-read / .cb-prose / .wbg-prose），三个板块互不串。
 *
 * ready 传「当前打开的路径」：换文件时才重新还原，同一个文件的重新渲染不误还原。
 * 写回放在 setTimeout(0)：正文是异步拉回来的，同步设会被随后到来的内容清掉。
 */
function useScrollMemo(bucket, selector, ready) {
  const readyRef = useRef(ready)
  readyRef.current = ready
  const restoringRef = useRef(false)
  useEffect(() => {
    const onScroll = (event) => {
      if (restoringRef.current) return
      const key = readyRef.current
      if (typeof key !== 'string' || key === '') return
      const node = event.target
      if (!node || typeof node.matches !== 'function') return
      if (!node.matches(selector)) return
      if (!bucket.scrollByPath || typeof bucket.scrollByPath !== 'object') bucket.scrollByPath = {}
      bucket.scrollByPath[key] = node.scrollTop
    }
    document.addEventListener('scroll', onScroll, true)
    return () => document.removeEventListener('scroll', onScroll, true)
  }, [bucket, selector])
  useEffect(() => {
    if (typeof ready !== 'string' || ready === '') return
    restoringRef.current = true
    const map = bucket.scrollByPath && typeof bucket.scrollByPath === 'object' ? bucket.scrollByPath : {}
    const value = typeof map[ready] === 'number' ? map[ready] : 0
    const timer = setTimeout(() => {
      const node = document.querySelector(selector)
      if (node) node.scrollTop = value
      restoringRef.current = false
    }, 0)
    return () => {
      clearTimeout(timer)
      restoringRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
}

    /**
     * 竖分隔线：拖动调整相邻区域宽度（2026-11-18 大王要求）。
     *
     * 实现照抄素材库 .vp-splitter：mousedown 时在 document 上挂
     * mousemove / mouseup，松手立刻摘掉，不留残余监听。
     *
     * dir='right' 往右拖变宽（左侧的列表栏）
     * dir='left'  往左拖变宽（右侧的助手栏）
     */
    const Splitter = ({ className, width, applyWidth, min, max, dir }) => {
      const onDown = (event) => {
        event.preventDefault()
        const startX = event.clientX
        const base = width
        const sign = dir === 'left' ? -1 : 1
        const onMove = (moveEvent) => {
          applyWidth(Math.min(max, Math.max(min, base + (moveEvent.clientX - startX) * sign)))
        }
        const onUp = () => {
          document.removeEventListener('mousemove', onMove)
          document.removeEventListener('mouseup', onUp)
          document.body.classList.remove('dsh-resizing')
        }
        document.body.classList.add('dsh-resizing')
        document.addEventListener('mousemove', onMove)
        document.addEventListener('mouseup', onUp)
      }
      return h('div', { className, title: '拖动调整宽度', onMouseDown: onDown })
    }

    /** 文件名（去扩展名）作为标题。 */
    function vaultTitleOf(path) {
      const name = path.includes('/') ? path.slice(path.lastIndexOf('/') + 1) : path
      const dot = name.lastIndexOf('.')
      return dot > 0 ? name.slice(0, dot) : name
    }

    /*
     * 视频 / 音频（2026-11-24 大王要求：不在页面里播，交给系统播放器）。
     *
     * 后缀表必须与 Host 侧 vault.js 的 PLAYABLE_EXTS 一致：
     * 前端用它决定「点开时压根不去请求 /file」—— 那边会按文本读、撞上二进制判定，
     * 报一句「暂不支持在页面里编辑」，而这类文件本来就没有可读的正文。
     * 注意别复用 isMediaName（Host 那张表还含 psd/zip，判播放会把压缩包也画成播放卡片）。
     */
    const PLAYABLE_FILE_PATTERN = /\.(mp4|m4v|mkv|mov|avi|wmv|flv|webm|mpg|mpeg|ts|3gp|mp3|wav|flac|aac|m4a|ogg|opus|wma|aiff|ape)$/i
    const AUDIO_FILE_PATTERN = /\.(mp3|wav|flac|aac|m4a|ogg|opus|wma|aiff|ape)$/i
    const isPlayablePath = (path) => typeof path === 'string' && PLAYABLE_FILE_PATTERN.test(path)
    const isAudioPath = (path) => typeof path === 'string' && AUDIO_FILE_PATTERN.test(path)

    /** 字节数 → 人话（播放卡片上标一句「12.4 MB」）。拿不到就返回空串，不显示。 */
    function vaultSizeLabel(bytes) {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return ''
      if (bytes < 1024) return bytes + ' B'
      const kb = bytes / 1024
      if (kb < 1024) return (kb < 10 ? kb.toFixed(1) : String(Math.round(kb))) + ' KB'
      const mb = kb / 1024
      if (mb < 1024) return (mb < 10 ? mb.toFixed(1) : String(Math.round(mb))) + ' MB'
      return (mb / 1024).toFixed(2) + ' GB'
    }
    /** 把目录树摊平成「路径集合」，用于校验最近打开里的条目是否还存在。 */
    function collectPaths(nodes, out) {
      const set = out || new Set()
      if (!Array.isArray(nodes)) return set
      for (const node of nodes) {
        if (node.type === 'dir') collectPaths(node.children || [], set)
        else if (typeof node.path === 'string') set.add(node.path)
      }
      return set
    }

    /**
     * 从当前文档里提取大纲。
     *
     * 两种数据来源分开处理，统一输出 { id, title, level, ordinal, source }：
     *   · 电子书：直接用 book.toc（服务端已经解析好，id 可用来定位章节元素）
     *   · Markdown：
     *       - 阅读模式 → 读已渲染的 .vp-read .v-h 节点（有 DOM 就不必再解析）
     *       - 编辑模式 → 扫描源码里的 ATX 标题行（^#{1,6}\s）
     *
     * ⚠️ 为什么 Markdown 不用解析全部内容：逐行扫一遍只要毫秒级，
     *    但**不要**在渲染阶段做 —— 大文件（5 万字）会让每次输入卡一下。
     *    所以放在 useMemo 里，依赖只有 doc.text / mode / book。
     *
     * ⚠️ ordinal 是「第几个标题」，用于阅读模式按顺序定位；不要用标题文本
     *    做 key —— 同名章节（比如多个「原文」）会撞。
     */
    function buildDocOutline(book, doc, mode) {
      if (book && Array.isArray(book.toc) && book.toc.length > 0) {
        return book.toc.map((node, index) => ({
          id: node.id,
          title: node.title,
          level: node.level || 1,
          ordinal: index,
          source: 'book',
        }))
      }
      if (!doc || typeof doc.text !== 'string') return []

      // 编辑模式 / 阅读模式都用源码扫描：比读 DOM 稳（DOM 可能还没渲染完），
      // 而且两种模式下结果一致，切模式不会让大纲跳动。
      const rows = []
      const lines = doc.text.split('\n')
      let ordinal = 0
      let inFence = false
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i]
        // 代码块里的 # 不是标题 —— 不排除的话，代码注释会把大纲灌满
        if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; continue }
        if (inFence) continue
        const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
        if (!m) continue
        rows.push({
          id: 'md-' + i,
          title: m[2].trim(),
          level: m[1].length,
          ordinal,
          line: i,
          source: 'md',
        })
        ordinal += 1
      }
      return rows
    }
    /** 取路径里的目录部分（用于「最近打开」右侧那句来源）。根目录返回空串。 */
    function dirOf(path) {
      if (typeof path !== 'string') return ''
      const i = path.lastIndexOf('/')
      return i < 0 ? '' : path.slice(0, i)
    }

    /**
     * 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前 / 日期。
     * 只用于「最近打开」右侧那列，粗略即可 —— 不做国际化。
     */
    function relTime(at) {
      const ms = typeof at === 'number' ? at : 0
      if (!ms) return ''
      const diff = Date.now() - ms
      if (diff < 0) return ''
      const min = Math.floor(diff / 60000)
      if (min < 1) return '刚刚'
      if (min < 60) return min + ' 分钟前'
      const hour = Math.floor(min / 60)
      if (hour < 24) return hour + ' 小时前'
      const day = Math.floor(hour / 24)
      if (day < 30) return day + ' 天前'
      const d = new Date(ms)
      return (d.getMonth() + 1) + '-' + d.getDate()
    }

    function vaultInlineNodes(text, keyBase) {
      const nodes = []
      let rest = text
      let index = 0
      const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)/g
      let match
      while ((match = pattern.exec(rest)) !== null) {
        if (match.index > index) nodes.push(rest.slice(index, match.index))
        const token = match[0]
        if (token.startsWith('`')) nodes.push(h('code', { className: 'v-code', key: `${keyBase}-c${index}` }, token.slice(1, -1)))
        else if (token.startsWith('**')) nodes.push(h('strong', { key: `${keyBase}-b${index}` }, token.slice(2, -2)))
        else nodes.push(h('em', { key: `${keyBase}-i${index}` }, token.slice(1, -1)))
        index = match.index + token.length
      }
      if (index < rest.length) nodes.push(rest.slice(index))
      return nodes
    }

    function syncReadFolding(container) {
      if (!container) return
      const children = Array.from(container.children)
      const foldStack = []
      for (const el of children) {
        const m = /^H([1-6])$/.exec(el.tagName || '')
        if (m) {
          const lv = Number(m[1])
          while (foldStack.length > 0 && foldStack[foldStack.length - 1] >= lv) {
            foldStack.pop()
          }
          if (foldStack.length > 0) el.setAttribute('data-fold-hidden', 'true')
          else el.removeAttribute('data-fold-hidden')
          if (el.getAttribute('data-folded') === 'true') foldStack.push(lv)
        } else {
          if (foldStack.length > 0) el.setAttribute('data-fold-hidden', 'true')
          else el.removeAttribute('data-fold-hidden')
        }
      }
    }

    function syncEditFolding(editor) {
      if (!editor) return
      const lines = Array.from(editor.querySelectorAll('.md-line'))
      const foldStack = []
      for (const el of lines) {
        const kind = el.getAttribute('data-kind') || ''
        const m = /^h([1-6])$/.exec(kind)
        if (m) {
          const lv = Number(m[1])
          while (foldStack.length > 0 && foldStack[foldStack.length - 1] >= lv) {
            foldStack.pop()
          }
          if (foldStack.length > 0) el.setAttribute('data-fold-hidden', 'true')
          else el.removeAttribute('data-fold-hidden')
          if (el.getAttribute('data-folded') === 'true') foldStack.push(lv)
        } else {
          if (foldStack.length > 0) el.setAttribute('data-fold-hidden', 'true')
          else el.removeAttribute('data-fold-hidden')
        }
        const next = el.nextSibling
        if (next && next.nodeName === 'BR') {
          if (el.getAttribute('data-fold-hidden') === 'true') next.setAttribute('data-fold-hidden', 'true')
          else next.removeAttribute('data-fold-hidden')
        }
      }
    }

    function onReadHeadingClick(event) {
      if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
        const sel = window.getSelection()
        if (sel && sel.toString() !== '') return
      }
      const target = event && event.target
      const heading = target && typeof target.closest === 'function'
        ? target.closest('.v-h, .md-read-h1, .md-read-h2, .md-read-h3, .md-read-h4, .md-read-h5, .md-read-h6')
        : null
      if (!heading) return
      const container = heading.parentElement
      if (!container) return
      const next = heading.getAttribute('data-folded') !== 'true'
      if (next) heading.setAttribute('data-folded', 'true')
      else heading.removeAttribute('data-folded')
      syncReadFolding(container)
    }

    function toggleAllHeadings(docBox, foldAll) {
      if (!docBox) return
      const readBox = docBox.querySelector('.vp-read, .cb-prose, .wbg-prose')
      if (readBox) {
        const headings = readBox.querySelectorAll('.v-h, .md-read-h1, .md-read-h2, .md-read-h3, .md-read-h4, .md-read-h5, .md-read-h6')
        headings.forEach((el) => {
          if (foldAll) el.setAttribute('data-folded', 'true')
          else el.removeAttribute('data-folded')
        })
        syncReadFolding(readBox)
        return
      }
      const editBox = docBox.querySelector('.vp-editor-surface, .cb-editor-surface, .wbg-editor-surface')
      if (editBox) {
        const headings = editBox.querySelectorAll('.md-line[data-kind^="h"]')
        headings.forEach((el) => {
          if (foldAll) el.setAttribute('data-folded', 'true')
          else el.removeAttribute('data-folded')
        })
        syncEditFolding(editBox)
      }
    }

    function renderVaultMarkdown(source, resolveImage) {
      const lines = source.split('\n')
      const blocks = []
      let index = 0
      let key = 0
      const nextKey = () => `b${key++}`

      while (index < lines.length) {
        const line = lines[index]

        if (line.trim().startsWith('```')) {
          const buffer = []
          index += 1
          while (index < lines.length && !lines[index].trim().startsWith('```')) {
            buffer.push(lines[index])
            index += 1
          }
          index += 1
          blocks.push(h('pre', { className: 'v-pre', key: nextKey() }, h('code', null, buffer.join('\n'))))
          continue
        }

        const image = /^!\[[^\]]*\]\(([^)]+)\)\s*$/i.exec(line.trim())
        if (image) {
          const src = resolveImage(image[1])
          blocks.push(
            src
              ? h('div', { className: 'v-imgwrap', key: nextKey() }, h('img', { className: 'v-img', src }))
              : h('p', { key: nextKey() }, line),
          )
          index += 1
          continue
        }

        const heading = /^(#{1,6})\s+(.*)$/.exec(line)
        if (heading) {
          const level = heading[1].length
          blocks.push(h(`h${level}`, { className: `v-h v-h${level}`, key: nextKey() }, vaultInlineNodes(heading[2], nextKey())))
          index += 1
          continue
        }

        if (line.trim().startsWith('>')) {
          const buffer = []
          while (index < lines.length && lines[index].trim().startsWith('>')) {
            buffer.push(lines[index].replace(/^\s*>\s?/, ''))
            index += 1
          }
          blocks.push(h('blockquote', { className: 'v-quote', key: nextKey() }, buffer.map((text, i) => h('div', { key: i }, vaultInlineNodes(text, `${key}-${i}`)))))
          continue
        }

        const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line)
        const ordered = /^(\s*)\d+[.、]\s+(.*)$/.exec(line)
        if (bullet || ordered) {
          const isOrdered = Boolean(ordered)
          const items = []
          while (index < lines.length) {
            const current = isOrdered ? /^(\s*)\d+[.、]\s+(.*)$/.exec(lines[index]) : /^(\s*)[-*]\s+(.*)$/.exec(lines[index])
            if (!current) break
            const content = current[2]
            const todo = /^\[([ xX])\]\s+(.*)$/.exec(content)
            if (todo) {
              const done = todo[1] !== ' '
              items.push(
                h(
                  'li',
                  { className: 'v-todo', 'data-done': done, key: items.length },
                  h('span', { className: 'v-todobox', 'aria-hidden': true }, done ? h(BoardIcon, { name: 'check', className: 'wb-ic-xs' }) : ''),
                  h('span', { className: 'v-todotext' }, vaultInlineNodes(todo[2], `${key}-${items.length}`)),
                ),
              )
            } else {
              items.push(h('li', { key: items.length }, vaultInlineNodes(content, `${key}-${items.length}`)))
            }
            index += 1
          }
          blocks.push(
            isOrdered
              ? h('ol', { className: 'v-list v-ol', key: nextKey() }, items)
              : h('ul', { className: 'v-list v-ul', key: nextKey() }, items),
          )
          continue
        }

        if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
          blocks.push(h('hr', { className: 'v-hr', key: nextKey() }))
          index += 1
          continue
        }

        if (line.trim() === '') {
          index += 1
          continue
        }

        const paragraph = [line]
        index += 1
        while (
          index < lines.length &&
          lines[index].trim() !== '' &&
          !/^(#{1,6})\s/.test(lines[index]) &&
          !/^(\s*)[-*]\s+/.test(lines[index]) &&
          !/^(\s*)\d+[.、]\s+/.test(lines[index]) &&
          !lines[index].trim().startsWith('>') &&
          !lines[index].trim().startsWith('```') &&
          !/^!\[[^\]]*\]\([^)]+\)\s*$/i.test(lines[index].trim()) &&
          !/^\s*(---+|\*\*\*+)\s*$/.test(lines[index])
        ) {
          paragraph.push(lines[index])
          index += 1
        }
        blocks.push(h('p', { className: 'v-p', key: nextKey() }, vaultInlineNodes(paragraph.join('\n'), nextKey())))
      }
      return blocks
    }

    /* ══ [t10b · 编辑态实时预览] 共享绘制层：──────────────────────────────────
     * 2026-11-19 大王要求「编辑态要和阅读态一个样子，只有当前行显示 md 符号」。
     *
     * 为什么放在这里：本层与 renderVaultMarkdown 共用同一套 md 正则，
     * 两处必须一起改，放隔壁才不容易脱节。
     *
     * 三条不能违反的契约（t10 段头注释）：
     *   ① draft 永远是 string；② 绝不 md↔HTML 互转；③ DOM 里除 <br> 外只多 span/strong/em/code，
     *      它们全部只承载「显示」，符号始终留在 .md-mark 里，靠 CSS 决定看不看得见。
     *      → 因此 editorToText(editorDom) === draft 这条不变量永远成立，存盘内容不变。
     *
     * 关键实测结论（推翻了几版想当然的做法，改之前请先读 helper 里的注释）：
     *   · 全局光标偏移绝不能用 Range.toString()（<br> 不产生字符，误差逐行累积）；
     *   · .md-line 必须 display:block + 所有 <br> display:none；
     *   · 空行/空壳行高度只能靠 min-height，:empty::after 对「内容全在 display:none 里」的行无效；
     *   · Enter / 多行粘贴 / 跨行删除 / 撤销 必须自己接管，否则浏览器会把结构搞坏。
     */
    /*
     * 编辑态实时预览（Live Preview）——共享绘制层。
     *
     * 大王 2026-11-19 要求（原话）：
     *   「不编辑那一行的时候就隐藏符号，选择那一行就显示出来，同时保留效果，
     *     删掉符号也同步取消效果」
     *
     * ══════════════════════════════════════════════════════════════════════
     * 一、唯一不变量（必须永远成立）
     * ══════════════════════════════════════════════════════════════════════
     *       editorToText(编辑区 DOM) === draft        // 逐字符相等
     *
     * editorToText 是既有的纯文本 walker（三处各一份，本次一个字都不改）：
     *   TEXT 累加 · BR → "\n" · DIV/P 前后补 "\n" · 其余递归。
     *
     * ══════════════════════════════════════════════════════════════════════
     * 二、为什么这样做（三条约束来自 client.js 里 t10 契约 §4.3）
     * ══════════════════════════════════════════════════════════════════════
     *   1. draft 必须还是 string —— 防抖/saveDoc/onBlur/按钮 disabled 全依赖它。
     *   2. 严禁 md↔HTML 互转 —— 这里只做「md 字符串 → 展示结构」的正向一次性渲染，
     *      反向永远走 editorToText 的纯文本逆转，不产生任何富文本序列化。
     *   3. 符号**不删**，包进 .md-mark，只靠 CSS 隐藏。
     *      → textContent 里符号一直都在 → 不变量天然成立。
     *      → 用户删掉符号（比如删掉 **），下一次渲染自然就没有 <strong> 了，
     *        「删掉符号也同步取消效果」自动满足，不需要额外逻辑。
     *
     * ══════════════════════════════════════════════════════════════════════
     * 三、结构（实测确定，改之前请先读 probe-*.js 的结论）
     * ══════════════════════════════════════════════════════════════════════
     *   <span class="md-line" data-line="0" data-kind="h2" data-active="false">
     *     <span class="md-mark">## </span>内容<span class="md-mark">**</span><strong>粗</strong><span class="md-mark">**</span>
     *   </span>
     *   <br>
     *   <span class="md-line" data-line="1" …>…</span>
     *
     *   · 所有 .md-line 都是 display:block，所有 <br> 都是 display:none。
     *     实测（probe-allblock.js）：block + 隐藏 br 时行距均匀（27px/行）、
     *     标题/引用/列表能画满宽（w=600），不变量全 true。
     *     —— 若沿用「inline + br 可见」，标题画不出满宽底边框；
     *        若「block + br 可见」，视觉上每行之间会多一个空行（实测 tops [23,47,109]）。
     *     —— <br> display:none 不影响 editorToText：它读 nodeName，不看 CSS。
     *   · 空行必须靠 .md-line { min-height: 1.85em } 撑住，绝不能用
     *     .md-line:empty::after{content:"\00a0"} —— 实测（评审 Q7）：
     *       真空行           :empty::after → 27.75px  ✅
     *       只有符号的行(## ) :empty::after → 0px      ❌ 整行塌陷、点不到，
     *                          此时行内唯一的内容是 display:none 的 .md-mark，
     *                          行不是 :empty，伪元素根本不生成。
     *     min-height 一行 CSS 同时治好两种行（实测均为 27.75px）。
     *
     * ══════════════════════════════════════════════════════════════════════
     * 四、重画时机（性能 + 光标稳定的关键）
     * ══════════════════════════════════════════════════════════════════════
     *   光标换行（点/方向键）→ mdSetActiveLine 只改 data-active 属性，不重画，光标纹丝不动
     *   普通字符输入        → 不重画（当前行本来就显示原始 md，无需渲染）
     *   行数变了/粘贴/撤销  → mdPaintEditor 全量重画 + 按全局字符偏移还原光标
     *   失焦                → mdPaintEditor(…, -1)，全部收成预览
     *   输入法组合结束      → 一律重画（浏览器可能已经破坏了 .md-line 结构）
     *
     * ══════════════════════════════════════════════════════════════════════
     * 五、必须接管的三件事（实测：不接管会丢换行 / 粘贴错乱）
     * ══════════════════════════════════════════════════════════════════════
     *   ① Enter：浏览器会把一行拆成两个**相邻 span 且不插 <br>**，
     *      editorToText 读出来是两个 span 直接相连 → 换行丢失。
     *   ② 多行粘贴：execCommand('insertText') 带 \n 会拆成多个行、还多出空行。
     *   ③ Ctrl+Z：全量重画会让原生 undo 栈失效，必须自己维护。
     *   入口函数：mdKeyDown / mdPasteInto / mdUndoRedo（在本文件末尾）。
     *   另外 mdRepaintLine 负责「活动行内删掉符号后效果立刻消失」。
     *
     * ══════════════════════════════════════════════════════════════════════
     * 六、配套 CSS（必须一起加，否则行会塌陷 / 符号挡不住）
     * ══════════════════════════════════════════════════════════════════════
     *   .md-mark                      { display: none; }
     *   .md-line[data-active="true"] .md-mark { display: inline; }
     *   .md-line                      { display: block; min-height: 1.85em; }
     *   .md-line:empty::after         { display: none; }   ← 不要用 content:"\00a0"
     *   <br>                          { display: none; }
     *   .md-line[data-kind^="h"]      { font-weight: 700; }  + 各级字号沿用阅读态
     *   .md-strong { font-weight: 700 } · .md-em { font-style: italic } · .md-code { 等宽 + 底色 }
     * 注意 .md-line 与 .md-mark 的 display 必须成对改：只改一个会导致
     * 「符号显示了但行塌了」或「行正常但符号还藏着」。
     */

    /** 一行开头的块级标记。捕获组 1 就是原始符号文本（含行尾空格）。 */
    const MD_HEAD_PATTERN = /^(#{1,6}[ \t]+|[ \t]*>[ \t]?|[ \t]*[-*][ \t]+\[[ xX]\][ \t]+|[ \t]*[-*][ \t]+|[ \t]*\d+[.、][ \t]+)/
    /** 行内标记：代码、加粗、斜体。与阅读态 vaultInlineNodes 的正则保持一致。 */
    const MD_INLINE_PATTERN = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\s\n][^*\n]*\*)/g
    /** 超过这个行数就不做预览渲染（纯文本模式），防大文档卡顿。 */
    const MD_PREVIEW_LINE_LIMIT = 2000

    /*
     * 整行图片（2026-11-24 大王要求支持粘贴图片）：
     *   ![](素材/图片/paste-....jpg)   —— 整行只有这一个图片语法。
     * 图片行不依赖上下文（不像 ``` 要一开一合），所以 mdLineNode 自己判，
     * 单行重画（mdRepaintLine）也能正确识别，不必由 mdPaintEditor 传下来。
     */
    const MD_IMAGE_LINE_PATTERN = /^!\[[^\]]*\]\(([^)]+)\)\s*$/

    /** 造一个「符号」span：文本照留，靠 CSS 决定看不看得见。 */
    function mdMarkNode(text) {
      const mark = document.createElement('span')
      mark.className = 'md-mark'
      mark.textContent = text
      return mark
    }

    /** 把一段带行内标记的纯文本铺进 parent：符号进 .md-mark，效果进语义标签。 */
    function mdInlineInto(parent, text) {
      MD_INLINE_PATTERN.lastIndex = 0
      let index = 0
      let match
      while ((match = MD_INLINE_PATTERN.exec(text)) !== null) {
        if (match.index > index) parent.appendChild(document.createTextNode(text.slice(index, match.index)))
        const token = match[0]
        if (token.charAt(0) === '`') {
          parent.appendChild(mdMarkNode('`'))
          const code = document.createElement('code')
          code.className = 'md-code'
          code.textContent = token.slice(1, -1)
          parent.appendChild(code)
          parent.appendChild(mdMarkNode('`'))
        } else if (token.slice(0, 2) === '**') {
          parent.appendChild(mdMarkNode('**'))
          const strong = document.createElement('strong')
          strong.className = 'md-strong'
          strong.textContent = token.slice(2, -2)
          parent.appendChild(strong)
          parent.appendChild(mdMarkNode('**'))
        } else {
          parent.appendChild(mdMarkNode('*'))
          const em = document.createElement('em')
          em.className = 'md-em'
          em.textContent = token.slice(1, -1)
          parent.appendChild(em)
          parent.appendChild(mdMarkNode('*'))
        }
        index = match.index + token.length
      }
      if (index < text.length) parent.appendChild(document.createTextNode(text.slice(index)))
    }

    /** 造一行的展示节点。active 只管 CSS 显示符号，不影响 DOM 里有没有符号。 */
    function mdLineNode(raw, index, active, forcedKind, imageSrc) {
      const span = document.createElement('span')
      span.className = 'md-line'
      span.setAttribute('data-line', String(index))
      span.setAttribute('data-active', active ? 'true' : 'false')
      /*
       * 代码块与分隔线（2026-11-23 单模式化）：阅读态渲染器不再参与，这两类
       * 得由编辑区自己画。它们要看上下文才能判（``` 一开一合），所以不在这里
       * 自己判，由 mdPaintEditor 顺着行序算好传下来。
       *   · pre：围栏行整行都是符号，包进 .md-mark（非当前行自动隐藏）；
       *          围栏内的行是代码，原样文本、不跑行内 markdown。
       *   · hr ：--- / *** / ___ 这种，整行都是符号。
       */
      if (forcedKind === 'pre') {
        span.setAttribute('data-kind', 'pre')
        if (/^\s*```/.test(raw)) span.appendChild(mdMarkNode(raw))
        else span.appendChild(document.createTextNode(raw))
        return span
      }
      if (forcedKind === 'hr') {
        span.setAttribute('data-kind', 'hr')
        span.appendChild(mdMarkNode(raw))
        return span
      }
      /*
       * 图片行（2026-11-24）：
       *   · 原始语法整段塞进 .md-mark —— 它 display:none，但 textContent 还在，
       *     所以 editorToText 读回来与 draft 一字不差（存盘安全的前提）；
       *   · 非当前行再叠一张缩略图（CSS 负责隐藏语法、显示图）；
       *   · 当前行只显示语法，方便改路径（与标题、列表的行内符号同一套语义）。
       */
      const imageMatch = MD_IMAGE_LINE_PATTERN.exec(raw)
      if (imageMatch) {
        span.setAttribute('data-kind', 'img')
        span.appendChild(mdMarkNode(raw))
        const url = typeof imageSrc === 'function' ? imageSrc(imageMatch[1]) : null
        if (typeof url === 'string' && url !== '') {
          const image = document.createElement('img')
          image.className = 'md-img'
          image.setAttribute('alt', '')
          image.setAttribute('loading', 'lazy')
          image.src = url
          span.appendChild(image)
        }
        return span
      }
      const head = MD_HEAD_PATTERN.exec(raw)
      let body = raw
      if (head) {
        const markText = head[1]
        body = raw.slice(markText.length)
        const trimmed = markText.trim()
        if (trimmed.charAt(0) === '#') {
          const level = trimmed.replace(/[^#]/g, '').length
          span.setAttribute('data-kind', 'h' + Math.min(Math.max(level, 1), 6))
        } else if (trimmed.charAt(0) === '>') {
          span.setAttribute('data-kind', 'quote')
        } else if (/\[[ xX]\]/.test(markText)) {
          span.setAttribute('data-kind', 'todo')
          if (/\[[xX]\]/.test(markText)) span.setAttribute('data-done', 'true')
        } else if (/^[-*]/.test(trimmed)) {
          span.setAttribute('data-kind', 'ul')
        } else {
          span.setAttribute('data-kind', 'ol')
        }
        span.appendChild(mdMarkNode(markText))
      } else {
        span.setAttribute('data-kind', 'p')
      }
      mdInlineInto(span, body)
      return span
    }

    /** 找到某个节点所属的 .md-line（不含 editor 自身）。 */
    function mdLineElementOf(editor, container) {
      let node = container && container.nodeType === 3 ? container.parentNode : container
      while (node && node !== editor) {
        if (node.nodeType === 1 && node.classList && node.classList.contains('md-line')) return node
        node = node.parentNode
      }
      return null
    }

    /** 读光标位置：{ line, offset }。offset 是「这一行里第几个字符」，含隐藏符号。 */
    function mdCaretSpot(editor) {
      if (!editor) return null
      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      if (!selection || selection.rangeCount === 0) return null
      const range = selection.getRangeAt(0)
      if (!editor.contains(range.startContainer)) return null
      const lineEl = mdLineElementOf(editor, range.startContainer)
      if (lineEl) {
        const line = Number(lineEl.getAttribute('data-line'))
        const probe = document.createRange()
        probe.setStart(lineEl, 0)
        try {
          probe.setEnd(range.startContainer, range.startOffset)
        } catch (error) {
          return { line: Number.isFinite(line) ? line : 0, offset: 0 }
        }
        return { line: Number.isFinite(line) ? line : 0, offset: probe.toString().length }
      }
      /* 降级模式（超长文档撤回纯文本）：整个编辑区只有一个文本节点。
         实测（评审 Q6）：不认这一路的话，降级态 mdCaretSpot 返回 null →
         mdCaretGlobal 也 null → 掉回预览时无法还原光标。 */
      if (range.startContainer.nodeType === 3 && range.startContainer.parentNode === editor) {
        const text = editor.textContent || ''
        const global = Math.max(0, Math.min(range.startOffset, text.length))
        return mdSpotOfGlobal(text, global)
      }
      /* 光标直接落在 editor 上（刚好压在 <br> 或块边界）：按子节点序号折算行。
         子节点是 [行0, br, 行1, br, …, 行n-1]。
         第 at 个子节点「之前」这个位置：
           · at 是偶数 → 落在第 at/2 行的行首
           · at 是奇数 → 落在第 (at-1)/2 行的**行尾**（紧跟在那一行的 <br> 之前）
         实测（评审 Q7 ③）：原来一律 Math.floor(at/2) 且 offset 恒为 0，
         导致点文档末尾光标跳回该行行首。 */
      if (range.startContainer === editor) {
        const at = Math.max(0, Math.min(range.startOffset, editor.childNodes.length))
        const lines = editor.querySelectorAll('.md-line')
        if (at % 2 === 1) {
          const line = Math.min((at - 1) / 2, Math.max(lines.length - 1, 0))
          const row = lines[line]
          return { line, offset: row ? row.textContent.length : 0 }
        }
        return { line: Math.min(at / 2, Math.max(lines.length - 1, 0)), offset: 0 }
      }
      return null
    }

    /**
     * 读光标的「全局字符偏移」：从编辑区开头数到光标处，含隐藏符号与换行。
     *
     * ⚠️ 绝对不能用 Range.toString() 算这个偏移 —— 实测（probe-caret.js）：
     *   Range.toString() 对 <br> **不产生任何字符**，而 editorToText 把每个 <br>
     *   算成 1 个 \n。用它算出来的全局偏移每跨一行就少 1，光标会一路往前跑。
     *   （实测：光标在第 2 行行首，正确全局偏移 6，Range.toString() 给 5；
     *     往返一次 spot 从 offset 3 变成 2。）
     * 正解：先按行取 spot，再用各行 textContent 长度累加 —— 与 editorToText 同源。
     */
    function mdCaretGlobal(editor) {
      if (!editor) return null
      const spot = mdCaretSpot(editor)
      if (!spot) return null
      const lines = editor.querySelectorAll('.md-line')
      let total = 0
      for (let index = 0; index < spot.line && index < lines.length; index += 1) {
        total += lines[index].textContent.length + 1
      }
      return total + spot.offset
    }

    /** 把全局字符偏移换算成 { line, offset }。 */
    function mdSpotOfGlobal(text, global) {
      const source = String(text)
      const limit = Math.max(0, Math.min(global, source.length))
      const before = source.slice(0, limit)
      const line = before.split('\n').length - 1
      const offset = limit - (before.lastIndexOf('\n') + 1)
      return { line, offset }
    }

    /**
     * 把光标摆到「第 line 行的第 offset 个字符」。
     *
     * ⚠️ 必须跳过 display:none 的 .md-mark —— 实测（评审 Q2）：
     *   符号隐藏时，offset 0..8 里有 [0,1,2,5,6] 这些位置会把光标放进隐藏的 ** 中间，
     *   那些落点 getClientRects().length === 0（光标看不见）。用户在 offset 2 敲 Q，
     *   draft 变成 "**Q粗体**后面的字" 而屏幕显示 "Q粗体后面的字" —— 字进了符号里，
     *   用户完全无法纠正。所以遇到隐藏节点一律跨过去，把 offset 折算到可见边界。
     */
    function mdPlaceCaret(editor, line, offset) {
      if (!editor) return
      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      if (!selection) return
      const lines = editor.querySelectorAll('.md-line')
      if (lines.length === 0) {
        const empty = document.createRange()
        empty.selectNodeContents(editor)
        empty.collapse(false)
        selection.removeAllRanges()
        selection.addRange(empty)
        return
      }
      const target = lines[Math.min(Math.max(line, 0), lines.length - 1)]
      const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      let remaining = Math.max(0, offset)
      let placed = false
      while (walker.nextNode()) {
        const current = walker.currentNode
        const length = current.nodeValue.length
        /* 这个文本节点所在的 span 被 CSS 隐藏了？整段跳过，不往里落。 */
        const holder = current.parentNode
        const hidden = holder && holder.nodeType === 1 && holder.classList
          && holder.classList.contains('md-mark')
        if (hidden) {
          if (remaining < length) remaining = 0
          else remaining -= length
          continue
        }
        if (remaining <= length) {
          /* 别落在代理对（emoji/扩展汉字）中间，那样会得到半个字符。 */
          if (remaining > 0 && remaining < length) {
            const code = current.nodeValue.charCodeAt(remaining - 1)
            if (code >= 0xd800 && code <= 0xdbff) remaining -= 1
          }
          range.setStart(current, remaining)
          range.collapse(true)
          placed = true
          break
        }
        remaining -= length
      }
      if (!placed) {
        range.selectNodeContents(target)
        range.collapse(false)
      }
      selection.removeAllRanges()
      selection.addRange(range)
    }

    /** 只改哪一行是「当前行」，不重画 DOM（光标完全不动）。 */
    function mdSetActiveLine(editor, activeLine) {
      if (!editor) return
      const lines = editor.querySelectorAll('.md-line')
      for (let index = 0; index < lines.length; index += 1) {
        lines[index].setAttribute('data-active', index === activeLine ? 'true' : 'false')
      }
    }

    /**
     * 重画整个编辑区。
     *
     * activeLine 为 -1 表示「没有当前行」（刚切文件 / 已失焦），所有行收成预览。
     * globalCaret 非 null 时优先用它还原光标（结构变了的场景必须走这条）。
     *
     * 行数超过 MD_PREVIEW_LINE_LIMIT 时降级为纯文本（node.textContent = text），
     * 行为与改造前一致，只是没有预览效果 —— 大文档不至于卡死。
     */
    function mdPaintEditor(editor, text, activeLine, globalCaret, imageSrc) {
      if (!editor) return
      const focused = typeof document !== 'undefined' && document.activeElement === editor
      const source = String(text).replaceAll('\u00a0', ' ')
      /* 显式传了 globalCaret 说明调用方知道结构要变、要求还原光标，
         这一路不能因为「当前没聚焦」就跳过 —— 程序中主动重画时（applyFormat、
         恢复历史版本、撤销）焦点常常还没落回来。 */
      const explicit = globalCaret !== undefined && globalCaret !== null
      const saved = explicit ? globalCaret : (focused ? mdCaretGlobal(editor) : null)
      const lines = source.split('\n')
      if (lines.length > MD_PREVIEW_LINE_LIMIT) {
        /* 超长文档降级：结构退回纯文本，光标偏移语义与 editorToText 完全一致 */
        editor.textContent = source
        if (saved !== null && (focused || explicit)) {
          const selection = window.getSelection()
          if (selection) {
            const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
            const range = document.createRange()
            let remaining = saved
            let placed = false
            while (walker.nextNode()) {
              const current = walker.currentNode
              if (remaining <= current.nodeValue.length) {
                range.setStart(current, remaining)
                range.collapse(true)
                placed = true
                break
              }
              remaining -= current.nodeValue.length
            }
            if (!placed) {
              range.selectNodeContents(editor)
              range.collapse(false)
            }
            selection.removeAllRanges()
            selection.addRange(range)
          }
        }
        return
      }
      const fragment = document.createDocumentFragment()
      const visible = Math.min(Math.max(activeLine, -1), lines.length - 1)
      /* 围栏状态要跨行累计：遇到 ``` 翻一次，围栏内的行都算代码 */
      let inFence = false
      for (let index = 0; index < lines.length; index += 1) {
        const raw = lines[index]
        const trimmed = raw.trim()
        let forcedKind = ''
        if (/^```/.test(trimmed)) {
          /* 围栏那一行本身也画成 pre（整行是符号，非当前行自动隐藏） */
          forcedKind = 'pre'
          inFence = !inFence
        } else if (inFence) {
          forcedKind = 'pre'
        } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
          forcedKind = 'hr'
        }
        fragment.appendChild(mdLineNode(raw, index, index === visible, forcedKind, imageSrc))
        if (index < lines.length - 1) fragment.appendChild(document.createElement('br'))
      }
      editor.textContent = ''
      editor.appendChild(fragment)
      if (saved !== null && (focused || explicit)) {
        const spot = mdSpotOfGlobal(source, saved)
        mdPlaceCaret(editor, spot.line, spot.offset)
      }
    }

    /** 编辑区当前的第几行（-1 表示光标不在里面）。 */
    function mdActiveLineOf(editor) {
      if (!editor) return -1
      const spot = mdCaretSpot(editor)
      return spot ? spot.line : -1
    }

    /* ══════════════════════════════════════════════════════════════════════
     * 以下三个是「接管浏览器默认行为」的助手。实测依据见文件头第五节。
     * ══════════════════════════════════════════════════════════════════════ */

    /**
     * 在 draft 的某个全局偏移处插入一段文本（可含 \n）。
     * Enter 与粘贴都走它：改的是字符串，不是 DOM。
     */
    function mdInsertText(draft, global, chunk) {
      const source = String(draft)
      const at = Math.max(0, Math.min(global, source.length))
      const next = source.slice(0, at) + chunk + source.slice(at)
      return { next, caret: at + chunk.length }
    }

    /**
     * 删除 draft 里的 [start, end) 区间，返回新字符串与新光标。
     * 跨行选中后退格/删除走它。
     */
    function mdDeleteRange(draft, start, end) {
      const source = String(draft)
      const from = Math.max(0, Math.min(Math.min(start, end), source.length))
      const to = Math.max(0, Math.min(Math.max(start, end), source.length))
      return { next: source.slice(0, from) + source.slice(to), caret: from }
    }

    /** 读当前选区在 draft 里的 [start, end) 全局偏移；没有选区时返回 null。 */
    function mdSelectionGlobal(editor) {
      if (!editor) return null
      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      if (!selection || selection.rangeCount === 0) return null
      const range = selection.getRangeAt(0)
      if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null
      const startSpot = mdCaretSpotOfNode(editor, range.startContainer, range.startOffset)
      const endSpot = mdCaretSpotOfNode(editor, range.endContainer, range.endOffset)
      if (startSpot === null || endSpot === null) return null
      return { start: Math.min(startSpot, endSpot), end: Math.max(startSpot, endSpot) }
    }

    /** 把「某节点 + 节点内偏移」换算成全局字符偏移（内部用，与 mdCaretSpot 同源）。 */
    function mdCaretSpotOfNode(editor, container, offset) {
      const lineEl = mdLineElementOf(editor, container)
      const lines = editor.querySelectorAll('.md-line')
      const lineTotal = (line) => {
        let total = 0
        for (let index = 0; index < line && index < lines.length; index += 1) {
          total += lines[index].textContent.length + 1
        }
        return total
      }
      if (!lineEl) {
        if (container === editor) {
          /* 与 mdCaretSpot 的 editor 边界分支保持一致：偶数落行首、奇数落前行末尾。 */
          const at = Math.max(0, Math.min(offset, editor.childNodes.length))
          if (at % 2 === 1) {
            const line = Math.min((at - 1) / 2, Math.max(lines.length - 1, 0))
            const row = lines[line]
            return lineTotal(line) + (row ? row.textContent.length : 0)
          }
          return lineTotal(Math.min(at / 2, Math.max(lines.length - 1, 0)))
        }
        /* 降级模式：整个编辑区一个文本节点，全局偏移就是 offset。 */
        if (container.nodeType === 3 && container.parentNode === editor) {
          return Math.max(0, Math.min(offset, (editor.textContent || '').length))
        }
        return null
      }
      const line = Number(lineEl.getAttribute('data-line'))
      const probe = document.createRange()
      probe.setStart(lineEl, 0)
      try {
        probe.setEnd(container, offset)
      } catch (error) {
        return null
      }
      return lineTotal(line) + probe.toString().length
    }

    /**
     * 极简撤销栈（Ctrl+Z / Ctrl+Shift+Z）。
     *
     * 为什么必须自己写：mdPaintEditor 每次都是整块重建 DOM，
     * 浏览器原生 undo 栈会与新的 DOM 对不上（实测能回退一次，之后失效）。
     * 这里只存 draft 字符串快照 + 光标，容量 100。
     */
    function mdUndoPush(stack, draft, caret) {
      const last = stack.length > 0 ? stack[stack.length - 1] : null
      if (last && last.draft === draft) return
      stack.push({ draft, caret: typeof caret === 'number' ? caret : 0 })
      if (stack.length > 100) stack.shift()
    }

    /* ══════════════════════════════════════════════════════════════════════
     * 下面三个是「接管浏览器默认行为」的**入口**（评审 P0-4）。
     * 不接管会怎样（全部实测过，见 probe-editing.js / probe-edit2.js）：
     *
     *   Enter（insertParagraph）
     *     浏览器把一行 .md-line 拆成**两个相邻 span 且不插 <br>**
     *     → editorToText 读成 "前半后半\n第二行"，换行凭空消失。
     *     Shift+Enter（insertLineBreak）更糟：往行 span 内部塞真实 \n 文本节点
     *     → 读成 "## 标题\n正文\n甲\n正文乙"，多出一个换行。
     *   行首 Backspace 合并两行 → 残留 <br> → "AAABBB\n"，尾部多一个 \n。
     *   跨行删除 → "ABIJ\n\nKLMNO"，中间凭空多一个空行。
     *   多行粘贴 → 拆成 3 行还多出空行 → "原始行ABC\n\n"。
     *
     * 所以：**结构变更一律不让浏览器做**，全部改成「改 draft 字符串 + 重画」。
     * ══════════════════════════════════════════════════════════════════════ */

    /**
     * 处理 Enter / 退格 / 删除 / 撤销。
     *
     * 返回 `{ handled, draft, caret }`：
     *   handled === true  → 调用方必须 preventDefault，然后 setDraft(draft)，
     *                        并在 DOM 更新后 mdPaintEditor(el, draft, spot.line, caret)
     *   handled === false → 什么都不用做，交给浏览器 / 普通输入路径
     *
     * draft 与 caret 是**输入参数**（当前 draft 与光标全局偏移），不是从 DOM 读的 ——
     * 这样同一个函数在 React 的旧 state 上也能得到确定结果。
     */
    function mdKeyDown(event, editor, draft, options) {
      if (!editor || !event) return { handled: false }
      const opts = options || {}
      const source = String(draft)
      const composing = editor.getAttribute('data-composing') === 'true'
      /* 输入法组合期间一律不接管，否则会把候选词的按键吃掉。 */
      if (composing || event.isComposing) return { handled: false }

      const selection = typeof window !== 'undefined' ? window.getSelection() : null
      const sel = mdSelectionGlobal(editor)
      const global = mdCaretGlobal(editor)
      /* 显式 caret 优先：调用方可能比 DOM 更清楚当前插入点（见文件头注释）。 */
      const caret = typeof opts.caret === 'number'
        ? Math.max(0, Math.min(opts.caret, source.length))
        : (global === null ? source.length : global)

      /* ---- Ctrl/Cmd + Z：撤销；Ctrl/Cmd + Shift + Z 或 Ctrl+Y：重做 ---- */
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const key = String(event.key).toLowerCase()
        if (key === 'z') {
          const result = event.shiftKey
            ? mdUndoRedo(opts.undoStack, opts.redoStack, source, caret, 'redo')
            : mdUndoRedo(opts.undoStack, opts.redoStack, source, caret, 'undo')
          return result === null ? { handled: false } : { handled: true, ...result }
        }
        if (key === 'y') {
          const result = mdUndoRedo(opts.undoStack, opts.redoStack, source, caret, 'redo')
          return result === null ? { handled: false } : { handled: true, ...result }
        }
        return { handled: false }
      }

      /* ---- Enter / Shift+Enter：都只插一个 \n ---- */
      if (event.key === 'Enter') {
        if (event.altKey) return { handled: false }
        const next = sel && sel.start !== sel.end
          ? mdDeleteRange(source, sel.start, sel.end)
          : { next: source, caret }
        const inserted = mdInsertText(next.next, next.caret, '\n')
        return { handled: true, draft: inserted.next, caret: inserted.caret }
      }

      /* ---- Backspace / Delete：有选区就先删选区，单字符删除交给浏览器 ---- */
      if (event.key === 'Backspace' || event.key === 'Delete') {
        if (sel && sel.start !== sel.end) {
          const removed = mdDeleteRange(source, sel.start, sel.end)
          return { handled: true, draft: removed.next, caret: removed.caret }
        }
        if (event.key === 'Backspace') {
          /* 行首退格：浏览器会合并两行并留下脏 <br>，自己删掉那个 \n 更干净。 */
          if (caret > 0 && source.charAt(caret - 1) === '\n') {
            const removed = mdDeleteRange(source, caret - 1, caret)
            return { handled: true, draft: removed.next, caret: removed.caret }
          }
          return { handled: false }
        }
        /* Delete 键：行尾删除同理，删掉后面那个 \n */
        if (caret < source.length && source.charAt(caret) === '\n') {
          const removed = mdDeleteRange(source, caret, caret + 1)
          return { handled: true, draft: removed.next, caret: removed.caret }
        }
        return { handled: false }
      }

      return { handled: false }
    }

    /**
     * 把剪贴板里的纯文本插进 draft（多行粘贴必须走这里）。
     *
     * ⚠️ 不要用 execCommand('insertText') 插多行文本：实测它会把文本拆成
     *    多个 .md-line 并各自补 <br>，读出来是 "原始行ABC\n\n"（内容挤在一起 + 多空行）。
     * 顺手把 \r\n / \r 统一成 \n —— 这是既有扁平实现的遗留缺陷，这里一并修掉。
     */
    function mdPasteInto(editor, draft, clipboardText, options) {
      const source = String(draft)
      const clean = String(clipboardText === null || clipboardText === undefined ? '' : clipboardText)
        .replace(/\r\n?/g, '\n')
      const sel = editor ? mdSelectionGlobal(editor) : null
      const global = editor ? mdCaretGlobal(editor) : null
      /* 与 mdKeyDown 一致：显式给的插入点优先于 DOM 里摸到的。 */
      const caret = typeof (options || {}).caret === 'number'
        ? Math.max(0, Math.min(options.caret, source.length))
        : (global === null ? source.length : global)
      const base = sel && sel.start !== sel.end
        ? mdDeleteRange(source, sel.start, sel.end)
        : { next: source, caret }
      const inserted = mdInsertText(base.next, base.caret, clean)
      return { draft: inserted.next, caret: inserted.caret }
    }

    /**
     * 撤销 / 重做。返回 `{ draft, caret }` 或 null（栈空，交给浏览器默认行为）。
     *
     * 为什么必须自己写：mdPaintEditor 每轮整块重建 DOM，浏览器原生 undo 栈
     * 与新的 DOM 对不上（实测只能回退一次，之后失效）。
     *
     * 约定：undoStack **不含当前 draft**，只有历史快照。
     *   undo → 弹出最后一个历史快照，把当前 draft 推进 redoStack
     *   redo → 反过来
     */
    function mdUndoRedo(undoStack, redoStack, draft, caret, mode) {
      const source = String(draft)
      const undo = Array.isArray(undoStack) ? undoStack : null
      const redo = Array.isArray(redoStack) ? redoStack : null
      if (mode === 'redo') {
        if (!redo || redo.length === 0) return null
        const snapshot = redo.pop()
        if (undo) mdUndoPush(undo, source, caret)
        return { draft: snapshot.draft, caret: snapshot.caret }
      }
      if (!undo || undo.length === 0) return null
      const snapshot = undo.pop()
      if (redo) mdUndoPush(redo, source, caret)
      return { draft: snapshot.draft, caret: snapshot.caret }
    }

    /**
     * 只重画一行（活动行内「删掉符号后效果也要跟着消失」靠它，评审 P1-1）。
     *
     * 普通输入不重画整个编辑区（为了性能），但那样用户删掉一个 * 时
     * <strong> 仍然存在 —— 与「删掉符号也同步取消效果」的验收要求不符。
     * 这里只对当前行重新解析，其余行不动，成本约 0.1ms。
     *
     * 返回 true 表示这一行的结构确实变了、调用方需要重摆光标。
     */
    function mdRepaintLine(editor, line, text, imageSrc) {
      if (!editor) return false
      const lines = editor.querySelectorAll('.md-line')
      const target = lines[line]
      if (!target) return false
      const raw = String(text).replaceAll('\u00a0', ' ')
      if (target.textContent === raw) return false
      const fresh = mdLineNode(raw, line, true, '', imageSrc)
      target.replaceWith(fresh)
      return true
    }

    /** 从整篇 draft 里取出第 line 行的原始文本（含符号）。 */
    function mdLineTextOf(text, line) {
      const lines = String(text).split('\n')
      return line >= 0 && line < lines.length ? lines[line] : ''
    }


    /* ══ [图片粘贴 · 2026-11-24] ══════════════════════════════════════════════
     * 大王问「md 文件不支持粘贴图片？」—— 当时确实不支持：三个编辑区都由
     * useMdPreview 接管粘贴，只读 clipboardData 的 text/plain，图片直接被丢掉。
     * 现在补上一条完整链路：
     *   粘贴 → 找 clipboard 里的 image/* → canvas 等比缩放 + JPEG 压缩
     *   → POST /raw 落到 素材/图片/paste-<时间戳>.jpg（沿用 Host 的按类型归位）
     *   → 光标处插一整行 ![](素材/图片/xxx.jpg) → 编辑区非当前行显示缩略图。
     *
     * 为什么存「库根相对路径」而不是「相对当前文档」：
     *   粘一次图，之后这份 md 可能被移动位置、或被别的板块引用；
     *   写 素材/图片/x.jpg 永远指向同一份文件，不会因为文档挪目录就 404。
     *   mdLineNode 的 imageSrc 认这个前缀，其余相对路径仍按文档目录解析。
     */
    const IMAGE_PASTE_DIR = '素材/图片/插入图片'
    /* 请求体上限是 2MB（index.js 的 BODY_LIMIT），base64 膨胀 4/3，
       所以压到 1.4MB 以内留出余量。手机原图（3~8MB）走这条都会缩下来。 */
    const IMAGE_PASTE_MAX_BYTES = 1400 * 1024
    const IMAGE_PASTE_MAX_EDGE = 1600

    /** 从剪贴板事件里挑第一张图片文件（复制文件、截图、手机相册都走这条）。 */
    function clipboardImageOf(data) {
      if (!data || !data.items) return null
      for (let index = 0; index < data.items.length; index += 1) {
        const item = data.items[index]
        if (!item || item.kind !== 'file' || typeof item.type !== 'string') continue
        if (!item.type.startsWith('image/')) continue
        const file = item.getAsFile()
        if (file) return file
      }
      return null
    }

    function loadImageFile(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file)
        const image = new Image()
        image.onload = () => { URL.revokeObjectURL(url); resolve(image) }
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image/decode-failed')) }
        image.src = url
      })
    }

    /**
     * 把粘贴进来的图片压成 JPEG base64。
     * 先按最长边 1600 缩，再逐档降质量；仍超限就再缩 20%，最多 6 轮。
     * 透明区域铺白底 —— JPEG 没有 alpha，不铺会变黑块（截图常见）。
     */
    async function compressPastedImage(file) {
      const image = await loadImageFile(file)
      const naturalWidth = image.naturalWidth || image.width || 1
      const naturalHeight = image.naturalHeight || image.height || 1
      const scale = Math.min(1, IMAGE_PASTE_MAX_EDGE / Math.max(naturalWidth, naturalHeight))
      let width = Math.max(1, Math.round(naturalWidth * scale))
      let height = Math.max(1, Math.round(naturalHeight * scale))
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      let base64 = ''
      for (let attempt = 0; attempt < 6; attempt += 1) {
        canvas.width = width
        canvas.height = height
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, width, height)
        context.drawImage(image, 0, 0, width, height)
        const quality = attempt === 0 ? 0.92 : Math.max(0.42, 0.92 - attempt * 0.12)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        const comma = dataUrl.indexOf(',')
        base64 = comma === -1 ? '' : dataUrl.slice(comma + 1)
        if (base64 !== '' && Math.floor((base64.length * 3) / 4) <= IMAGE_PASTE_MAX_BYTES) {
          return { dataBase64: base64, ext: 'jpg' }
        }
        width = Math.max(1, Math.round(width * 0.8))
        height = Math.max(1, Math.round(height * 0.8))
      }
      if (base64 === '') throw new Error('image/encode-failed')
      return { dataBase64: base64, ext: 'jpg' }
    }

    /** 复制图片本体到系统剪贴板；若环境不支持图片剪贴板则退回打开本地所在文件夹。 */
    async function copyImageToClipboard(imgSrc, relPath) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem === 'function') {
          const resp = await fetch(imgSrc, { credentials: 'same-origin' })
          const rawBlob = await resp.blob()
          let pngBlob = rawBlob
          if (rawBlob.type !== 'image/png') {
            const bitmap = await createImageBitmap(rawBlob)
            const canvas = document.createElement('canvas')
            canvas.width = bitmap.width
            canvas.height = bitmap.height
            const ctx2d = canvas.getContext('2d')
            if (ctx2d) ctx2d.drawImage(bitmap, 0, 0)
            pngBlob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b || rawBlob), 'image/png'))
          }
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
          return true
        }
      } catch {
        /* 剪贴板写入图片失败，退回打开本地文件夹 */
      }
      if (typeof relPath === 'string' && relPath !== '') {
        await openFolderAt(relPath)
      }
      return false
    }

    /** 压缩 + 落盘，返回真正写进去的库根相对路径（Host 会按后缀归位，以返回值为准）。 */
    async function uploadPastedImage(file) {
      const made = await compressPastedImage(file)
      const now = new Date()
      const pad = (value) => String(value).padStart(2, '0')
      const stamp = String(now.getFullYear())
        + pad(now.getMonth() + 1) + pad(now.getDate())
        + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds())
      const salt = Math.random().toString(36).slice(2, 6)
      const path = IMAGE_PASTE_DIR + '/paste-' + stamp + '-' + salt + '.' + made.ext
      const saved = await vaultApiPost('/raw', { path, dataBase64: made.dataBase64 })
      return saved && typeof saved.path === 'string' && saved.path !== '' ? saved.path : path
    }

    /**
     * 编辑区预览用的图片地址解析（只在 Live Preview 里用）。
     * 与素材区阅读态的 resolveImage 有两点不同：
     *   ① 认 素材/ 文案/ 写作/ 开头的库根相对路径（粘贴进来的图就是这种）；
     *   ② 没有选中项就不拼 URL，直接返回 null（图片行只显示语法）。
     */
    function previewImageSrcOf(docPath, tick) {
      const suffix = '&tick=' + String(typeof tick === 'number' ? tick : 0)
      return (src) => {
        const raw = String(src || '').trim()
        if (raw === '') return null
        if (/^(https?:|data:|blob:)/i.test(raw)) return raw
        if (raw.startsWith('/')) return raw
        if (/^(素材|文案|写作)\//.test(raw)) return VAULT_API + '/raw?path=' + encodeURIComponent(raw) + suffix
        const base = typeof docPath === 'string' && docPath.includes('/') ? docPath.slice(0, docPath.lastIndexOf('/')) : ''
        const parts = (base === '' ? [] : base.split('/')).concat(raw.split('/'))
        const out = []
        for (const part of parts) {
          if (part === '' || part === '.') continue
          if (part === '..') out.pop()
          else out.push(part)
        }
        if (out.length === 0) return null
        return VAULT_API + '/raw?path=' + encodeURIComponent(out.join('/')) + suffix
      }
    }

        /* ══════════════════════════════════════════════════════════════════════
         * 编辑区接线（三处共用）
         *
         * 三块编辑器（素材区 / 文案区 / 写作区）各有一份 editorToText 与各自的
         * draft state，但「预览怎么接进去」这部分逻辑完全相同：
         *   光标换行 → 只切 data-active；普通输入 → 只重画本行；
         *   Enter / 粘贴 / 跨行删 / 撤销 → 改 draft 字符串再整块重画。
         * 收成一个 hook，避免三份分叉（三份分叉正是这类改动最容易回退的地方）。
         * ══════════════════════════════════════════════════════════════════════ */

        /**
         * 给 contenteditable 接上实时预览。
         *
         * 参数：
         *   editorRef     编辑区 DOM 的 ref（三个板块各自已有）
         *   draft         当前 markdown 原文（string）
         *   setDraft      更新 draft
         *   editorToText  DOM → 纯文本（三处各有一份，语义必须与 mdPaintEditor 同源）
         *   onDirty       标记文档已改动（可选）
         *   uploadImage   粘贴图片时的上传函数（可选；不传就只粘文字）
         *   imageSrc      图片行路径 → 可显示地址（可选）
         *   onError       上传失败的回调（可选）
         *
         * 返回 { props, paint, sync, ... }：
         *   props 展开到 contenteditable 节点上；
         *   paint / sync 供组件在「外部改了 draft」之后把 DOM 对齐。
         */
        function useMdPreview(config) {
          const draft = typeof config.draft === 'string' ? config.draft : ''
          const editorRef = config.editorRef
          const setDraft = config.setDraft
          const editorToText = config.editorToText
          const onDirty = config.onDirty
          /* 图片粘贴（2026-11-24）：传上传函数才接管图片粘贴；imageSrc 负责把
             图片行里的路径换成本地 /raw 地址（不给就只显示语法、不出缩略图）。 */
          const uploadImage = config.uploadImage
          const onInsertImage = config.onInsertImage
          const imageSrc = config.imageSrc
          const readOnly = config.readOnly === true
          const t = typeof config.t === 'function' ? config.t : (key) => key
          /* 编辑区右键菜单（2026-11-26）：只在可编辑区域触发，电子书等只读区严格隔离 */
          const [ctxMenu, setCtxMenu] = useState(null)
          const ctxMenuRef = useRef(null)
          ctxMenuRef.current = ctxMenu
          const [lightboxSrc, setLightboxSrc] = useState('')

          /* draft 的最新值：事件回调拿到的 props 可能是上一轮的，统一从这里读 */
          const draftRef = useRef(draft)
          draftRef.current = draft
          /* 当前行（-1 = 不在编辑区）：只有这一行显示 md 符号 */
          const activeRef = useRef(-1)
          /* 最近一次已知的全局字符偏移：整块重画后靠它还原光标 */
          const caretRef = useRef(0)
          /* 输入法组合中：期间一律不碰 DOM */
          const composingRef = useRef(false)
          /* 自建撤销栈（浏览器原生的对不上重建后的 DOM，实测只能退一次） */
          const undoRef = useRef([])
          const redoRef = useRef([])
          /* 打字合并撤销：600ms 内的连续输入算一步，否则每个字符都要退一次 */
          const lastUndoRef = useRef(0)

          const el = () => (editorRef ? editorRef.current : null)

          /** 把 text 画进编辑区；line 传 undefined 时按焦点自适应。 */
          const paint = (text, caret, line) => {
            const node = el()
            if (!node) return
            /*
             * caret 传 null / undefined = 「调用方没有要求还原光标」（切文件、外部改 draft）。
             * 这时绝不能拿 caretRef.current 顶上去当显式光标：mdPaintEditor 只在显式光标
             * 或编辑区已聚焦时才摆选区，而显式光标会绕过聚焦判断 —— 结果是切文件时悄悄
             * 往编辑区里放一个折叠选区，浏览器就在那儿画一个光标，看着像自动进了编辑态
             * （2026-11-24 大王反馈：切文件不该出现光标）。
             */
            const explicitCaret = typeof caret === 'number'
            const at = explicitCaret ? caret : caretRef.current
            const spot = mdSpotOfGlobal(text, at)
            /*
             * 没聚焦又不是显式要求还原光标 → 一律当成「没有当前行」（-1）：
             * 所有行都收成预览、符号全部隐藏。否则切文件时默认把第 0 行标成当前行，
             * 那一行的 ## / ** 会显示出来，看着像已经进了编辑态。
             */
            const focused = typeof document !== 'undefined' && document.activeElement === node
            const active = typeof line === 'number' ? line : (focused || explicitCaret ? spot.line : -1)
            activeRef.current = active
            caretRef.current = at
            mdPaintEditor(node, text, active, explicitCaret ? at : null, imageSrc)
          }

          /**
           * 把外部改掉的 draft 落到 DOM（点格式按钮、恢复历史版本、AI 改写回来）。
           *
           * 判据用 editorToText(el) === draft，不用 textContent === draft：
           * 预览模式下 textContent 恰好等于 draft，但降级模式下也相等。
           * 用 editorToText 两条路径都对，而且它正是「存盘内容」的定义。
           */
          const sync = () => {
            const node = el()
            if (!node) return
            if (composingRef.current) return
            if (editorToText(node) === draft) return
            paint(draft, null, -1)
          }

          const markDirty = () => {
            if (typeof onDirty === 'function') onDirty()
          }

          const pushUndo = () => {
            mdUndoPush(undoRef.current, draftRef.current, caretRef.current)
            redoRef.current.length = 0
            lastUndoRef.current = Date.now()
          }

          /** 打字用的合并压栈：只在距上一次压栈超过 600ms 时记一帧。 */
          const pushUndoThrottled = () => {
            const now = Date.now()
            if (now - lastUndoRef.current > 600) pushUndo()
          }

          /** 把一次结构变更落到 draft + DOM（Enter / 粘贴 / 撤销都走这里）。 */
          const commit = (next, caret) => {
            const node = el()
            if (!node) return
            draftRef.current = next
            caretRef.current = caret
            const spot = mdSpotOfGlobal(next, caret)
            activeRef.current = spot.line
            setDraft(next)
            mdPaintEditor(node, next, spot.line, caret, imageSrc)
            markDirty()
          }

          /* ── 光标换行：只切属性，不重画（整块重画会掉帧、还会抖光标）── */
          const onSelect = () => {
            /* 组合中不动 DOM（连属性也不改）：改 data-active 会让隐藏符号显隐
               切换，正在组的字会被重排。2026-11-22 修。 */
            if (composingRef.current) return
            const node = el()
            if (!node) return
            const spot = mdCaretSpot(node)
            if (!spot) return
            const at = mdCaretGlobal(node)
            if (at !== null) caretRef.current = at
            if (spot.line === activeRef.current) return
            activeRef.current = spot.line
            mdSetActiveLine(node, spot.line)
          }

          const onFocus = () => {
            /* 组合中不重画（聚焦时会整块重画，会把正在组的拼音打散）。 */
            if (composingRef.current) return
            const node = el()
            if (!node) return
            const spot = mdCaretSpot(node)
            const line = spot ? spot.line : 0
            activeRef.current = line
            /* 聚焦时要让本行露出符号，所以必须重画一次（此时用 DOM 里的光标） */
            const at = mdCaretGlobal(node)
            mdPaintEditor(node, draftRef.current, line, at, imageSrc)
          }

          const onBlur = () => {
            activeRef.current = -1
            const node = el()
            if (node) mdSetActiveLine(node, -1)
            markDirty()
          }

          /* ── 结构变更一律不让浏览器做 ── */

          /* 点菜单外或滚动时自动收起右键菜单 */
          useEffect(() => {
            if (ctxMenu === null) return undefined
            if (typeof document === 'undefined') return undefined
            const onDown = (event) => {
              const target = event && event.target
              if (target && typeof target.closest === 'function' && target.closest('.md-ctxmenu') !== null) return
              setCtxMenu(null)
            }
            const onScroll = () => setCtxMenu(null)
            document.addEventListener('mousedown', onDown)
            document.addEventListener('scroll', onScroll, true)
            return () => {
              document.removeEventListener('mousedown', onDown)
              document.removeEventListener('scroll', onScroll, true)
            }
          }, [ctxMenu])

          const onDoubleClick = (event) => {
            const target = event && event.target
            const hitImg = target && typeof target.closest === 'function' ? target.closest('.md-img') : null
            if (!hitImg || !hitImg.src) return
            event.preventDefault()
            event.stopPropagation()
            setLightboxSrc(hitImg.src)
          }

          const onContextMenu = (event) => {
            if (readOnly) return
            const node = el()
            if (!node) return
            event.preventDefault()
            event.stopPropagation()
            const source = draftRef.current
            const target = event && event.target
            const hitImg = target && typeof target.closest === 'function' ? target.closest('.md-img') : null
            const vw = typeof window !== 'undefined' ? window.innerWidth : 1920
            const vh = typeof window !== 'undefined' ? window.innerHeight : 1080
            if (hitImg) {
              const lineEl = hitImg.closest('.md-line')
              const allLines = Array.from(node.querySelectorAll('.md-line'))
              const imgLine = lineEl ? allLines.indexOf(lineEl) : -1
              const rawImgLine = imgLine >= 0 ? mdLineTextOf(source, imgLine) : ''
              const m = MD_IMAGE_LINE_PATTERN.exec(rawImgLine)
              const imgRelPath = m ? m[1] : ''
              const x = Math.min(event.clientX, Math.max(8, vw - 168))
              const y = Math.min(event.clientY, Math.max(8, vh - 96))
              setCtxMenu({ kind: 'image', x, y, line: imgLine, imgSrc: hitImg.src || '', imgRelPath })
              return
            }
            const sel = mdSelectionGlobal(node)
            const fallbackAt = Math.max(0, Math.min(caretRef.current, source.length))
            const start = sel ? sel.start : fallbackAt
            const end = sel ? sel.end : fallbackAt
            const line = mdSpotOfGlobal(source, start).line
            const rawLine = mdLineTextOf(source, line)
            const hMatch = /^(#{1,6})[ \t]+/.exec(rawLine)
            const headingLevel = hMatch ? hMatch[1].length : 0
            const menuW = 248
            const menuH = 472
            const x = Math.min(event.clientX, Math.max(8, vw - menuW - 8))
            const y = Math.min(event.clientY, Math.max(8, vh - menuH - 8))
            setCtxMenu({ kind: 'text', x, y, start, end, line, headingLevel, hasSel: end > start })
          }

          const applyMenuAction = (kind, arg) => {
            const ctx = ctxMenuRef.current
            setCtxMenu(null)
            if (readOnly || ctx === null) return
            const node = el()
            if (!node) return
            const source = draftRef.current
            const start = Math.max(0, Math.min(ctx.start, source.length))
            const end = Math.max(start, Math.min(ctx.end, source.length))
            const lineRange = () => {
              const from = source.lastIndexOf('\n', start - 1) + 1
              const probeEnd = end > start && source.charAt(end - 1) === '\n' ? end - 1 : end
              const nlAfter = source.indexOf('\n', probeEnd)
              const to = nlAfter === -1 ? source.length : nlAfter
              return { from, to, lines: source.slice(from, to).split('\n') }
            }
            if (kind === 'imgCopy') {
              if (ctx.imgSrc) void copyImageToClipboard(ctx.imgSrc, ctx.imgRelPath || '')
              return
            }
            const replaceRange = (chunk, onOwnLine) => {
              const latest = draftRef.current
              const from = Math.max(0, Math.min(start, latest.length))
              const to = Math.max(from, Math.min(end, latest.length))
              const base = to > from ? mdDeleteRange(latest, from, to) : { next: latest, caret: from }
              let payload = String(chunk || '').replace(/\r\n?/g, '\n')
              if (onOwnLine) {
                const before = base.next.slice(0, base.caret)
                const after = base.next.slice(base.caret)
                const head = before === '' || before.endsWith('\n') ? '' : '\n'
                const tail = after === '' || after.startsWith('\n') ? '' : '\n'
                payload = head + payload + tail
              }
              const inserted = mdInsertText(base.next, base.caret, payload)
              if (inserted.next === latest) return
              pushUndo()
              commit(inserted.next, inserted.caret)
            }
            if (kind === 'imgDelete') {
              if (typeof ctx.line !== 'number' || ctx.line < 0) return
              const all = source.split('\n')
              if (ctx.line >= all.length) return
              pushUndo()
              all.splice(ctx.line, 1)
              const next = all.join('\n')
              const newCaret = Math.min(source.split('\n').slice(0, ctx.line).join('\n').length, next.length)
              commit(next, newCaret)
              return
            }
            if (kind === 'insertImage') {
              if (typeof onInsertImage === 'function') onInsertImage({ start, end })
              return
            }
            if (kind === 'copy') {
              const copied = end > start ? source.slice(start, end) : mdLineTextOf(source, ctx.line)
              if (copied !== '') void writeClipboard(copied)
              return
            }
            if (kind === 'paste') {
              if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
                void navigator.clipboard.readText().then((clip) => {
                  if (typeof clip !== 'string' || clip === '') return
                  replaceRange(clip, false)
                }).catch(() => { if (typeof config.onError === 'function') config.onError(new Error(t('mdCtxClipboardDenied'))) })
              }
              return
            }
            if (kind === 'pasteRich') {
              void (async () => {
                try {
                  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.read === 'function') {
                    const items = await navigator.clipboard.read()
                    for (const item of items) {
                      if (item && Array.isArray(item.types) && item.types.includes('text/html')) {
                        const htmlBlob = await item.getType('text/html')
                        const htmlText = await htmlBlob.text()
                        const md = clipboardHtmlToMd(htmlText)
                        if (md !== '') { replaceRange(md, false); return }
                      }
                    }
                    for (const item of items) {
                      if (item && Array.isArray(item.types) && item.types.includes('text/plain')) {
                        const txtBlob = await item.getType('text/plain')
                        const txt = await txtBlob.text()
                        if (txt !== '') { replaceRange(txt, false); return }
                      }
                    }
                  }
                  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
                    const clip = await navigator.clipboard.readText()
                    if (typeof clip === 'string' && clip !== '') replaceRange(clip, false)
                  }
                } catch {
                  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
                    try {
                      const clip = await navigator.clipboard.readText()
                      if (typeof clip === 'string' && clip !== '') { replaceRange(clip, false); return }
                    } catch {}
                  }
                  if (typeof config.onError === 'function') config.onError(new Error(t('mdCtxClipboardDenied')))
                }
              })()
              return
            }
            if (kind === 'pasteImage') {
              void (async () => {
                try {
                  let imgPath = ''
                  if (typeof uploadImage === 'function' && typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.read === 'function') {
                    try {
                      const items = await navigator.clipboard.read()
                      for (const item of items) {
                        const imgType = item && Array.isArray(item.types) ? item.types.find((tp) => typeof tp === 'string' && tp.startsWith('image/')) : null
                        if (!imgType) continue
                        const blob = await item.getType(imgType)
                        if (blob) { imgPath = await uploadImage(blob); break }
                      }
                    } catch {}
                  }
                  if (!imgPath) {
                    const hostRes = await vaultApiPost('/paste-clipboard-image', {}).catch(() => null)
                    if (hostRes && typeof hostRes.path === 'string' && hostRes.path !== '') imgPath = hostRes.path
                  }
                  if (!imgPath) {
                    if (typeof config.onError === 'function') config.onError(new Error(t('mdCtxNoImageInClipboard')))
                    return
                  }
                  replaceRange('![](' + imgPath + ')', true)
                } catch (err) {
                  if (typeof config.onError === 'function') config.onError(err)
                }
              })()
              return
            }
            if (kind === 'heading') {
              const level = typeof arg === 'number' ? Math.max(0, Math.min(6, arg)) : 0
              const rng = lineRange()
              const single = rng.lines.length === 1
              const outLines = rng.lines.map((lineText) => {
                const existing = /^(#{1,6})[ \t]+/.exec(lineText)
                const currentLv = existing ? existing[1].length : 0
                const body = existing ? lineText.slice(existing[0].length) : lineText
                if (level === 0) return body
                if (single && currentLv === level) return body
                if (!single && body.trim() === '') return lineText
                return '#'.repeat(level) + ' ' + body
              })
              const joined = outLines.join('\n')
              const next = source.slice(0, rng.from) + joined + source.slice(rng.to)
              if (next === source) return
              pushUndo()
              commit(next, rng.from + joined.length)
              return
            }
            if (kind === 'bold' || kind === 'italic' || kind === 'code') {
              const mark = kind === 'bold' ? '**' : (kind === 'italic' ? '*' : String.fromCharCode(96))
              const mLen = mark.length
              const sample = kind === 'bold' ? t('vaultFormatBoldSample') : (kind === 'italic' ? t('mdCtxItalicSample') : t('vaultFormatCodeSample'))
              let next = source
              let caret = start
              if (end > start) {
                const picked = source.slice(start, end)
                const innerDouble = kind === 'italic' && picked.startsWith('**') && picked.endsWith('**')
                const outerDouble = kind === 'italic' && start >= 2 && source.slice(start - 2, start) === '**' && source.slice(end, end + 2) === '**'
                if (!innerDouble && picked.length >= mLen * 2 && picked.startsWith(mark) && picked.endsWith(mark)) {
                  const unwrapped = picked.slice(mLen, picked.length - mLen)
                  next = source.slice(0, start) + unwrapped + source.slice(end)
                  caret = start + unwrapped.length
                } else if (!outerDouble && start >= mLen && source.slice(start - mLen, start) === mark && source.slice(end, end + mLen) === mark) {
                  next = source.slice(0, start - mLen) + picked + source.slice(end + mLen)
                  caret = start - mLen + picked.length
                } else {
                  next = source.slice(0, start) + mark + picked + mark + source.slice(end)
                  caret = start + mLen + picked.length + mLen
                }
              } else {
                next = source.slice(0, start) + mark + sample + mark + source.slice(end)
                caret = start + mLen + sample.length
              }
              if (next === source) return
              pushUndo()
              commit(next, caret)
              return
            }
            if (kind === 'quote' || kind === 'ul' || kind === 'todo') {
              const prefix = kind === 'quote' ? '> ' : (kind === 'ul' ? '- ' : '- [ ] ')
              const matchRe = kind === 'quote' ? /^>[ \t]?/ : (kind === 'ul' ? /^[-*][ \t]+(?!\[[ xX]\])/ : /^[-*][ \t]+\[[ xX]\][ \t]+/)
              const rng = lineRange()
              const nonEmpty = rng.lines.filter((lineText) => lineText.trim() !== '')
              const allMatched = nonEmpty.length > 0 && nonEmpty.every((lineText) => matchRe.test(lineText))
              const outLines = rng.lines.map((lineText) => {
                if (allMatched) return lineText.replace(matchRe, '')
                if (rng.lines.length > 1 && lineText.trim() === '') return lineText
                return prefix + lineText.replace(/^(?:>[ \t]?|[-*][ \t]+\[[ xX]\][ \t]+|[-*][ \t]+)/, '')
              })
              const joined = outLines.join('\n')
              const next = source.slice(0, rng.from) + joined + source.slice(rng.to)
              if (next === source) return
              pushUndo()
              commit(next, rng.from + joined.length)
              return
            }
            if (kind === 'hr') {
              const rng = lineRange()
              const insertAt = rng.to
              const head = insertAt > 0 && source.charAt(insertAt - 1) !== '\n' ? '\n\n' : '\n'
              const tail = insertAt < source.length && source.charAt(insertAt) === '\n' ? '\n' : '\n\n'
              const chunk = head + '---' + tail
              const next = source.slice(0, insertAt) + chunk + source.slice(insertAt)
              pushUndo()
              commit(next, insertAt + chunk.length)
            }
          }

          const renderMenu = () => {
            const lightbox = lightboxSrc !== ''
              ? h('div', {
                className: 'md-lightbox',
                role: 'dialog',
                'aria-modal': 'true',
                onClick: () => setLightboxSrc(''),
              },
                h('img', {
                  className: 'md-lightbox-img',
                  src: lightboxSrc,
                  alt: '',
                  onClick: (e) => e.stopPropagation(),
                }),
                h('button', {
                  type: 'button',
                  className: 'md-lightbox-close',
                  'aria-label': t('cancel'),
                  onClick: () => setLightboxSrc(''),
                }, '×'),
              )
              : null
            if (readOnly || ctxMenu === null) return lightbox
            const keep = (event) => { event.preventDefault(); event.stopPropagation() }
            if (ctxMenu.kind === 'image') {
              return h(Fragment, null,
                lightbox,
                h('div', {
                  className: 'vp-ctxmenu md-ctxmenu md-ctxmenu-img',
                  style: { left: ctxMenu.x + 'px', top: ctxMenu.y + 'px' },
                  onMouseDown: keep,
                  onContextMenu: (event) => event.preventDefault(),
                },
                  h('button', {
                    type: 'button',
                    className: 'vp-ctxmenu-item md-ctx-item',
                    onMouseDown: keep,
                    onClick: () => applyMenuAction('imgCopy'),
                  }, h('span', null, t('mdCtxImgCopy'))),
                  h('button', {
                    type: 'button',
                    className: 'vp-ctxmenu-item md-ctx-item md-ctx-danger',
                    onMouseDown: keep,
                    onClick: () => applyMenuAction('imgDelete'),
                  }, h('span', null, t('mdCtxImgDelete'))),
                ),
              )
            }
            return h(Fragment, null,
              lightbox,
              h(
                'div',
                {
                  className: 'vp-ctxmenu md-ctxmenu',
                  style: { left: ctxMenu.x + 'px', top: ctxMenu.y + 'px' },
                  onMouseDown: keep,
                  onContextMenu: (event) => event.preventDefault(),
                },
                h('div', { className: 'md-ctx-label' }, t('mdCtxHeading')),
                h(
                  'div',
                  { className: 'md-ctx-hrow' },
                  [0, 1, 2, 3, 4, 5, 6].map((lv) => h(
                    'button',
                    {
                      key: 'h' + lv,
                      type: 'button',
                      className: 'md-ctx-hbtn',
                      'data-h': String(lv),
                      'data-active': ctxMenu.headingLevel === lv ? 'true' : 'false',
                      onMouseDown: keep,
                      onClick: () => applyMenuAction('heading', lv),
                    },
                    lv === 0 ? t('mdCtxParagraph') : ('H' + lv),
                  )),
                ),
                h('i', { className: 'vp-ctxmenu-sep' }),
                h('div', { className: 'md-ctx-label' }, t('mdCtxFormat')),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item md-ctx-bold', onMouseDown: keep, onClick: () => applyMenuAction('bold') },
                  h('span', null, t('mdCtxBold')),
                  h('span', { className: 'md-ctx-tag' }, '**B**'),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('italic') },
                  h('span', null, t('mdCtxItalic')),
                  h('span', { className: 'md-ctx-tag' }, '*I*'),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('code') },
                  h('span', null, t('mdCtxCode')),
                  h('span', { className: 'md-ctx-tag' }, String.fromCharCode(96, 67, 96)),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('quote') },
                  h('span', null, t('mdCtxQuote')),
                  h('span', { className: 'md-ctx-tag' }, '>'),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('ul') },
                  h('span', null, t('mdCtxBullet')),
                  h('span', { className: 'md-ctx-tag' }, '-'),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('todo') },
                  h('span', null, t('mdCtxTodo')),
                  h('span', { className: 'md-ctx-tag' }, '[ ]'),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('hr') },
                  h('span', null, t('mdCtxHr')),
                  h('span', { className: 'md-ctx-tag' }, '---'),
                ),
                h('i', { className: 'vp-ctxmenu-sep' }),
                h('div', { className: 'md-ctx-label' }, t('mdCtxInsertEdit')),
                typeof onInsertImage === 'function'
                  ? h(
                    'button',
                    { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('insertImage') },
                    h('span', null, t('mdCtxInsertImage')),
                  )
                  : null,
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('copy') },
                  h('span', null, t('mdCtxCopy')),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('paste') },
                  h('span', null, t('mdCtxPaste')),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('pasteRich') },
                  h('span', null, t('mdCtxPasteRich')),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-ctxmenu-item md-ctx-item', onMouseDown: keep, onClick: () => applyMenuAction('pasteImage') },
                  h('span', null, t('mdCtxPasteImage')),
                ),
              ),
            )
          }

          const onKeyDown = (event) => {
            if (event && event.key === 'Escape') {
              if (lightboxSrc !== '') {
                event.preventDefault()
                setLightboxSrc('')
                return
              }
              if (ctxMenuRef.current !== null) {
                event.preventDefault()
                setCtxMenu(null)
                return
              }
            }
            const node = el()
            if (!node) return
            const result = mdKeyDown(event, node, draftRef.current, {
              undoStack: undoRef.current,
              redoStack: redoRef.current,
            })
            if (!result || result.handled !== true) return
            event.preventDefault()
            if (result.draft === draftRef.current) return
            /* 撤销 / 重做自己已经维护好栈；其余结构变更才压栈 */
            const isUndoRedo = (event.ctrlKey || event.metaKey) && /^z|^y$/i.test(String(event.key))
            if (!isUndoRedo) pushUndo()
            commit(result.draft, result.caret)
          }

          /*
           * 粘贴：图片优先（2026-11-24）。
           *   · 剪贴板里有 image/* → 上传到 素材/图片/ 再在光标处插一行 ![](路径)；
           *   · 否则退回纯文本粘贴（mdPasteInto 会归一 \r\n）。
           * 上传是异步的，所以这里先 preventDefault 把粘贴吞掉，等图落盘再 commit；
           * 失败只报错、不动 draft —— 绝不能因为图没传上去把文字粘贴也吃掉。
           */
          const onPaste = (event) => {
            const node = el()
            if (!node) return
            event.preventDefault()
            const data = event.clipboardData
            const picture = typeof uploadImage === 'function' ? clipboardImageOf(data) : null
            if (picture) {
              const source = draftRef.current
              const sel = mdSelectionGlobal(node)
              const start = sel ? sel.start : Math.max(0, Math.min(caretRef.current, source.length))
              const end = sel ? sel.end : start
              void (async () => {
                let path = ''
                try {
                  path = await uploadImage(picture)
                } catch (err) {
                  if (typeof config.onError === 'function') config.onError(err)
                  return
                }
                if (typeof path !== 'string' || path === '') return
                /* 图片语法必须独占一行，若有选区先替换选区 */
                const latest = draftRef.current
                const from = Math.max(0, Math.min(start, latest.length))
                const to = Math.max(from, Math.min(end, latest.length))
                const base = to > from ? mdDeleteRange(latest, from, to) : { next: latest, caret: from }
                const before = base.next.slice(0, base.caret)
                const after = base.next.slice(base.caret)
                const head = before === '' || before.endsWith('\n') ? '' : '\n'
                const tail = after.startsWith('\n') || after === '' ? '' : '\n'
                const chunk = head + '![](' + path + ')' + tail
                const result = mdInsertText(base.next, base.caret, chunk)
                if (typeof result.next !== 'string' || result.next === latest) return
                pushUndo()
                commit(result.next, result.caret)
              })()
              return
            }
            const raw = data ? data.getData('text/plain') : ''
            if (raw === '') return
            const result = mdPasteInto(node, draftRef.current, raw)
            if (result.draft === draftRef.current) return
            pushUndo()
            commit(result.draft, result.caret)
          }

          /*
           * 普通输入：浏览器已经把字符插进 DOM 了，只把这一行重新解析一次。
           * 只重画一行的两个原因：
           *   ① 性能：整块重画在 1900 行文档上是 8ms，每次按键都做会掉帧；
           *   ② 光标：整块重画必须重摆光标，容易抖；单行只需要行内还原。
           * 但也正因为不整块重画，必须显式调 mdRepaintLine ——
           * 否则用户删掉一个 * 时 <strong> 还在，「删符号也同步取消效果」就不成立。
           */
          const onInput = (event) => {
            if (composingRef.current) return
            const node = event && event.currentTarget ? event.currentTarget : el()
            if (!node) return
            const next = editorToText(node)
            if (next === draftRef.current) return
            pushUndoThrottled()
            draftRef.current = next
            const spot = mdCaretSpot(node)
            const at = mdCaretGlobal(node)
            caretRef.current = at === null ? next.length : at
            const line = spot ? spot.line : 0
            activeRef.current = line
            setDraft(next)
            if (next.split('\n').length !== node.querySelectorAll('.md-line').length) {
              /* 行数变了，说明浏览器做了结构性编辑（不该发生）：退回整块重画 */
              mdPaintEditor(node, next, line, caretRef.current, imageSrc)
              return
            }
            mdSetActiveLine(node, line)
            const repainted = mdRepaintLine(node, line, mdLineTextOf(next, line), imageSrc)
            if (repainted) {
              const offset = mdSpotOfGlobal(next, caretRef.current).offset
              mdPlaceCaret(node, line, offset)
            }
            markDirty()
          }

          const onCompositionStart = () => {
            composingRef.current = true
            const node = el()
            if (node) node.setAttribute('data-composing', 'true')
          }

          /*
           * 组合结束：Chrome 里 compositionend **先于** input 触发，
           * 同步读 DOM 会读到还没提交的旧内容，在回调里直接重画还会把候选框顶开。
           * 所以推到微任务里做。
           */
          const onCompositionEnd = (event) => {
            composingRef.current = false
            const node = event && event.currentTarget ? event.currentTarget : el()
            if (node) node.removeAttribute('data-composing')
            const finish = () => {
              const target = el()
              if (!target) return
              const next = editorToText(target)
              if (next === draftRef.current) {
                /* 内容没变也要重画一次：组合期间 DOM 结构与预览不一致 */
                mdPaintEditor(target, draftRef.current, activeRef.current, undefined, imageSrc)
                return
              }
              draftRef.current = next
              const spot = mdCaretSpot(target)
              const at = mdCaretGlobal(target)
              caretRef.current = at === null ? next.length : at
              activeRef.current = spot ? spot.line : 0
              setDraft(next)
              mdPaintEditor(target, next, activeRef.current, caretRef.current, imageSrc)
              markDirty()
            }
            if (typeof queueMicrotask === 'function') queueMicrotask(finish)
            else setTimeout(finish, 0)
          }

          const onMouseDown = (event) => {
            const target = event && event.target
            const lineEl = target && typeof target.closest === 'function'
              ? target.closest('.md-line[data-kind^="h"]')
              : null
            if (!lineEl) return
            const rect = lineEl.getBoundingClientRect()
            if (event.clientX - rect.left > 22) return
            event.preventDefault()
            const editor = el()
            if (!editor) return
            const next = lineEl.getAttribute('data-folded') !== 'true'
            if (next) lineEl.setAttribute('data-folded', 'true')
            else lineEl.removeAttribute('data-folded')
            syncEditFolding(editor)
          }

          return {
            props: {
              onMouseDown,
              onSelect,
              onFocus,
              onBlur,
              onKeyDown,
              onPaste,
              onInput,
              onCompositionStart,
              onCompositionEnd,
              onContextMenu,
              onDoubleClick,
            },
            renderMenu,
            paint,
            sync,
            pushUndo,
            activeLine: () => activeRef.current,
            caretGlobal: () => caretRef.current,
          }
        }




    function VaultIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 20
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M4.5 2.5h5l2.5 2.5v8a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-9.5a1 1 0 0 1 1-1z' }),
        h('path', { d: 'M9.5 2.5V5H12' }),
        h('path', { d: 'M5.75 8h4.5M5.75 10.5h3' }),
      )
    }

    // ── [t7 · 视觉主题] 阅读底色与磨砂玻璃 ──────────────────────────────────
    //
    // 三条硬规矩（t2 调研 + t3 契约 §3.5，违反会在换主题时白底白字）：
    //   1. 颜色一律 var(--dsw-alias-*, 兜底) 或由它 color-mix 推导，禁止裸 hex
    //   2. backdrop-filter 绝不挂在元素本身（会成为包含块导致整块不渲染），
    //      只挂 ::before + isolation:isolate + z-index:-1，并配 @supports 降级
    //   3. 只写 .dn-reader 作用域内的 --dn-reader-* 变量，不碰全局字体/字号令牌
    //
    // 作用域边界（与 t4 排版字体的分工）：
    //   我管：--dn-reader-paper / -ink / -muted / -accent / -soft / -tint
    //         -surface / -frost / -blur（全部只落在 .dn-reader 上）
    //   t4 管：--dn-reader-font / -headfont / -size / -zoom / -line
    //   两组零重叠；我绝不写 font-size / font-family / line-height。

    /** 动态样式节点 id：t4 的字号/行距变量靠它注入。 */
    const READER_STYLE_ID = 'dsh-notes:reader-style'

    /**
     * 阅读底色预设。**只存 id，不存颜色值。**
     *
     * 颜色的唯一来源是 CSS 常量里那组 `.dn-reader[data-rt-bg="…"]` 规则，
     * 不是这里 —— 这里只负责「有哪些选项、每个选项在下拉框里叫什么」。
     * 这样做有三个好处：
     *   1. 单一真相源：不会出现「JS 里一套颜色、CSS 里另一套」的对不上。
     *   2. 主题切换由 CSS 变量自己完成（令牌翻转 → 配色跟着翻转），JS 不用重算。
     *   3. 没有颜色字符串需要净化，注入面为零。
     */
    const READER_BACKGROUNDS = [
      { id: '', labelKey: 'readerBgAuto' },
      { id: 'white', labelKey: 'readerBgWhite' },
      { id: 'cream', labelKey: 'readerBgCream' },
      { id: 'green', labelKey: 'readerBgGreen' },
      { id: 'dark', labelKey: 'readerBgDark' },
    ]

    /** 底色 id 净化：只认白名单，非法值回落 ''（跟随主题）。 */
    function readerBgOf(value) {
      return READER_BACKGROUNDS.some((item) => item.id === value) ? value : ''
    }

    /** 数值净化：非有限数或越界一律回到 fallback，并取整。 */
    function clampInt(value, min, max, fallback) {
      const num = typeof value === 'number' ? value : Number(value)
      if (!Number.isFinite(num)) return fallback
      return Math.min(max, Math.max(min, Math.round(num)))
    }

    // ── [t4 · 排版字体] 字体切换与字号缩放 ────────────────────────────────────
    //
    // 防 CSS 注入的核心思路（比「净化后再拼」更彻底 —— **根本不拼**）：
    //
    //   服务端与客户端之间只传**字体 id**（如 'song'、'kai'），真正的
    //   font-family 值（'"Microsoft YaHei", "微软雅黑", sans-serif' 这种
    //   带引号逗号的完整堆栈）**只存在于 CSS 常量的静态规则里**，按
    //   .dn-reader[data-rf-font="song"] 选中。
    //
    //   于是用户数据唯一的用途是当 HTML 属性值（React 会转义），
    //   永远不会被拼进任何 CSS 文本 —— 注入面为零，而不是「净化后安全」。
    //   这与 t7 处理底色的做法一致（data-rt-bg + 静态配色规则）。
    //
    //   在此之上仍叠三道闸门（纵深防御，抄 avatar 的 fontStackOrEmpty 思路）：
    //     1. id 必须匹配形状正则 /^[a-z]{0,8}$/
    //     2. id 必须在白名单内
    //     3. 服务端 reader-settings.js 里同样的闸门再过一遍（客户端不可信）
    //
    // 变量命名空间（与 t7 的分工，零重叠）：
    //   t4 独占：--dn-reader-size / -zoom / -line + data-rf-font / data-rf-headfont
    //   t7 独占：--dn-reader-paper / -ink / -muted / -accent / -soft / -tint
    //            -surface / -frost / -blur + data-rt-bg / data-rt-frost
    // 我只设 font-size / font-family / line-height；t7 只设颜色类属性。
    // 绝不碰 --dsh-content-font-size 等全局令牌（会连带整个会话区、
    // 并与 DSH 官方字号设置抢变量）。

    /** 我在共用动态 style 节点里的分段标记（与 t7 的 t7:start/end 同格式）。 */
    const RF_STYLE_BEGIN = '/* t4:start */'
    const RF_STYLE_END = '/* t4:end */'

    /** 字号区间（px）。默认 14 与改造前 .vp-read 的既有排版一致，避免存量笔记跳版。 */
    const RF_SIZE_MIN = 12
    const RF_SIZE_MAX = 28
    const RF_SIZE_DEFAULT = 14
    /** 行距倍数。 */
    const RF_LINE_MIN = 1.4
    const RF_LINE_MAX = 2.4
    const RF_LINE_DEFAULT = 1.85

    /**
     * 字体清单。与头像气泡插件（dsh-conversation-avatar client.js:55-63）
     * 保持同一批字体，用户换插件不会觉得字体「换了一批」。
     *
     * ⚠️ stack 字段**仅供生成静态 CSS 常量时参考**，运行时从不被写进 CSS 文本；
     * 运行期只有 id 在流动。改动本表必须同步服务端 reader-settings.js 的 FONT_IDS。
     */
    const READER_FONTS = [
      { id: '', labelKey: 'readerFontAuto', stack: 'inherit' },
      { id: 'yahei', labelKey: 'readerFontYahei', stack: '"Microsoft YaHei", "微软雅黑", sans-serif' },
      { id: 'noto', labelKey: 'readerFontNoto', stack: '"Noto Sans SC", "Microsoft YaHei", sans-serif' },
      { id: 'song', labelKey: 'readerFontSong', stack: 'SimSun, "宋体", serif' },
      { id: 'hei', labelKey: 'readerFontHei', stack: '"黑体", SimHei, sans-serif' },
      { id: 'kai', labelKey: 'readerFontKai', stack: 'KaiTi, "楷体", serif' },
      { id: 'fang', labelKey: 'readerFontFang', stack: 'FangSong, "仿宋", serif' },
    ]

    /** id 形状闸门：小写字母，最长 8。挡掉引号、分号、花括号等一切逃逸字符。 */
    const RF_ID_SHAPE = /^[a-z]{0,8}$/

    /** 字体 id 净化：形状 + 白名单两道都过才认，否则回落 ''（跟随主题）。 */
    function readerFontOf(value) {
      if (typeof value !== 'string') return ''
      if (!RF_ID_SHAPE.test(value)) return ''
      return READER_FONTS.some((item) => item.id === value) ? value : ''
    }

    /** 行距净化：与 clampInt 同思路，但保留两位小数。 */
    function readerLineOf(value) {
      const num = typeof value === 'number' ? value : Number(value)
      if (!Number.isFinite(num)) return RF_LINE_DEFAULT
      return Math.min(RF_LINE_MAX, Math.max(RF_LINE_MIN, Math.round(num * 100) / 100))
    }

    /**
     * 把 t4 的运行时变量写进共用 style 节点。
     *
     * 关键：节点是 t4 与 t7 共用的，所以**不能整体覆写 textContent**。
     * 只替换自己的标记段；段不存在就追加；节点不存在才创建。
     * 写进去的只有 clamp 过的**数字**，连字体名都不会出现在这里。
     */
    function syncReaderFontStyle(css) {
      if (typeof document === 'undefined' || !document.head) return
      const block = css.trim() === '' ? '' : `${RF_STYLE_BEGIN}\n${css}\n${RF_STYLE_END}`
      let style = document.getElementById(READER_STYLE_ID)
      if (!style) {
        if (block === '') return
        style = document.createElement('style')
        style.id = READER_STYLE_ID
        style.setAttribute('data-plugin', 'dsh-notes')
        style.textContent = block
        document.head.appendChild(style)
        return
      }
      const current = style.textContent || ''
      const begin = current.indexOf(RF_STYLE_BEGIN)
      const end = current.indexOf(RF_STYLE_END)
      if (begin !== -1 && end !== -1 && end > begin) {
        // 已有我的段：就地替换，其余（t7 的段）原样保留
        style.textContent = current.slice(0, begin) + block + current.slice(end + RF_STYLE_END.length)
      } else {
        style.textContent = block === '' ? current : `${current.trimEnd()}\n${block}\n`
      }
    }

    /**
     * 生成 t4 的运行时 CSS。只声明变量 —— 具体怎么落到文字上是静态 CSS 的事。
     * 字号直接就是最终像素值，不再乘缩放系数（用户反馈缩放与字号两个控件互相打架，
     * 已简化为只用 A-/A+ 调字号，zoom 恒为 1）。
     */
    function readerFontCss(sizePx, lineHeight) {
      return ['.dn-reader {', `  --dn-reader-size: ${sizePx}px;`, `  --dn-reader-line: ${lineHeight};`, '}'].join('\n')
    }


    /** 笔记库面板：左树右编辑，编辑/阅读双模式。 */
    function VaultPage(props) {      const t = props.t
      const ctx = props.ctx
      const embedded = props.embedded === true
      const [root, setRoot] = useState(typeof props.root === 'string' ? props.root : undefined)
      const [rootDraft, setRootDraft] = useState('')
      const vaultConsoleOpen = embedded && props.consoleOpen === true
      const setVaultConsoleOpen = (v) => { if (typeof props.onSetConsoleOpen === 'function') props.onSetConsoleOpen(Boolean(v)) }
      const vaultAssistRef = useRef(null)
      const [vaultAssistStatus, setVaultAssistStatus] = useState({ sessionId: '', busy: false, running: false, pendingInfo: null })
      const [vaultSubagents, setVaultSubagents] = useState({ lead: { active: false, phase: 'idle', toolName: '' }, agents: [], events: [] })
      const refreshVaultSubagents = async (sid) => {
        const id = typeof sid === 'string' ? sid : vaultAssistStatus.sessionId
        if (!id) { setVaultSubagents({ lead: { active: false, phase: 'idle', toolName: '' }, agents: [], events: [] }); return }
        try {
          const res = await vaultApiGet('/studio-subagents?session=' + encodeURIComponent(id))
          if (res && typeof res === 'object') setVaultSubagents(res)
        } catch {}
      }
      useEffect(() => {
        if (!vaultConsoleOpen) return undefined
        void refreshVaultSubagents(vaultAssistStatus.sessionId)
        if (!vaultAssistStatus.sessionId) return undefined
        const timer = setInterval(() => { void refreshVaultSubagents(vaultAssistStatus.sessionId) }, vaultAssistStatus.busy ? 1500 : 5000)
        return () => clearInterval(timer)
      }, [vaultConsoleOpen, vaultAssistStatus.sessionId, vaultAssistStatus.busy])
      const dispatchVault = (promptText) => {
        if (!vaultAssistRef.current || typeof vaultAssistRef.current.fill !== 'function') { setMessage('素材助手尚未就绪'); return }
        setVaultConsoleOpen(false)
        vaultAssistRef.current.fill(promptText)
        flashMessage('已填入素材助手输入框，修改或补充后即可发送')
      }
      const [asideW, setAsideW] = useState(() => {
        try {
          const raw = Number(window.localStorage.getItem('dsh-notes:vaultAsideW'))
          return Number.isFinite(raw) && raw >= 200 && raw <= 640 ? raw : 300
        } catch {
          return 300
        }
      })
      useEffect(() => {
        try { window.localStorage.setItem('dsh-notes:vaultAsideW', String(asideW)) } catch {}
      }, [asideW])
      const [rootError, setRootError] = useState('')

      const [tree, setTree] = useState([])
      /** 文件树排序方式：name / date / size。初值 name，设置读回来后再对齐。 */
      /*
       * 三个固定库（2026-11-18 定案）。
       * 它们是「元文件夹」：固定存在、不可删除、不可改名，
       * 插件只读写这三个库里面，库根下的其他东西一律不碰。
       * 服务端 libraries.js 里有同一份名单，两边必须一致。
       */
      const FIXED_LIBS = ['素材', '文案', '写作']
      const isFixedLib = (path) => typeof path === 'string' && FIXED_LIBS.includes(path)
      const [sortBy, setSortBy] = useState('name')
      /** 排序下拉是否展开。 */
      const [sortOpen, setSortOpen] = useState(false)
      const [expanded, setExpanded] = useState(() => BOARD_MEMO.vault.expanded || {})
      /* 需求5：素材区树展开状态写回内存 */
      useEffect(() => { BOARD_MEMO.vault.expanded = expanded }, [expanded])
      const [selected, setSelected] = useState(null)
      /* 当前在中栏打开的文件（2026-11-26 方案 6A）：点左栏文件夹只展开/选中，不清空阅读区 */
      const [openedFile, setOpenedFile] = useState(null)
      const [doc, setDoc] = useState(null) // { path, title, text, mtime, dirty }
      const [draft, setDraft] = useState('')
      /* 单模式（2026-11-23 大王定案「只保留电子书的阅读态」）：
         普通文档恒为编辑态，只有电子书这类只读文档才走阅读态。 */
      const mode = doc !== null && doc.readOnly === true ? 'read' : 'edit'
      const [saveState, setSaveState] = useState('idle')
      const [message, setMessage] = useState('')
      /*
       * 切到工作台外再切回来（2026-11-19 大王要求）：把「打开的文件」写回内存。
       * 主面板 main 是 keyed slot，切到会话页时整个工作台被卸载，这些 state
       * 随之丢掉 → 切回来是空白首页。
       * 2026-11-23 单模式化：不再记「阅读还是编辑」（只有一个状态），
       * 滚动位置改记编辑面 .dn-edit-surface。
       */
      useEffect(() => {
        BOARD_MEMO.vault.selectedPath = openedFile && typeof openedFile.path === 'string' ? openedFile.path : ''
      }, [openedFile])
      useScrollMemo(BOARD_MEMO.vault, '.dn-edit-surface', doc ? doc.path : '')
      const [error, setError] = useState('')
      const [imageTick, setImageTick] = useState(0)
      const [confirmDelete, setConfirmDelete] = useState(false)
      /*
       * 右键菜单状态：{ node, x, y } | null。
       *
       * 大王要求把「移动」「删除」从工具栏挪到右键菜单，界面上不再留按钮。
       * x/y 是视口坐标，菜单用 position: fixed 定位，避免被树面板的 overflow 裁掉。
       */
      const [ctxMenu, setCtxMenu] = useState(null)
      /*
       * 原地改名的目标（2026-11-19）：新建完立刻改名时，setSelected 还没生效，
       * commitRename 拿 selected 会拿到旧值或 null。这里记住真正要改的那一项。
       */
      const renameTargetRef = useRef(null)
      const [renaming, setRenaming] = useState(false)
      const [renameDraft, setRenameDraft] = useState('')
      const [renameError, setRenameError] = useState('')
      /*
       * 新建命名框（2026-11-24 大王要求）：{ kind: 'dir' | 'file', dir, value } | null。
       * 点了 ＋ 只把这个摆出来，回车才真的创建；空名字等于取消。
       */
      const [createPending, setCreatePending] = useState(null)
      /*
       * 固定分组 ＋ 的下拉（2026-11-26 大王要求）：{ path, left, top } | null。
       * 点 ＋ 弹两项「新建文件 / 新建文件夹」，落点跟随当前选中项（见 createDirInGroup）。
       */
      const [createMenu, setCreateMenu] = useState(null)
      const [history, setHistory] = useState([])
      const [historyError, setHistoryError] = useState('')
      const [query, setQuery] = useState('')
      const [searching, setSearching] = useState(false)
      const [results, setResults] = useState([])
      const [searchError, setSearchError] = useState('')
      const [treeWidth, setTreeWidth] = useState(() => {
        try {
          const saved = window.localStorage.getItem('dsh-notes:treeWidth')
          const value = saved === null ? NaN : Number(saved)
          return Number.isFinite(value) ? Math.min(620, Math.max(160, value)) : 260
        } catch {
          return 260
        }
      })
      /* 右栏目录（大纲）宽度（2026-11-26 大王要求「目录栏也做成可以拖动宽度的」）：
         和左栏 treeWidth 一样存 localStorage，不动服务端 settings。 */
      const [tocW, setTocW] = useState(() => {
        try {
          const saved = window.localStorage.getItem('dsh-notes:tocWidth')
          const value = saved === null ? NaN : Number(saved)
          return Number.isFinite(value) ? Math.min(520, Math.max(200, value)) : 268
        } catch {
          return 268
        }
      })
      /* 左栏收起（2026-11-24 大王要求）：整条缩成 30px 窄栏，只留一个展开按钮 */
      const [treeHidden, setTreeHidden] = useState(false)
      const [moveOpen, setMoveOpen] = useState(false)
      const [moveTargets, setMoveTargets] = useState([])
      // ── [t4 阅读排版] ── 正文字体 / 字号 / 行距。默认值先本地兜底，服务端读取失败也不影响阅读。
      //    标题字体已按用户要求移除：标题跟随正文，不做单独设置。
      const [readerFont, setReaderFont] = useState('')
      const [readerFontSize, setReaderFontSize] = useState(RF_SIZE_DEFAULT)
      const [readerLine, setReaderLine] = useState(RF_LINE_DEFAULT)
      const [readerFontReady, setReaderFontReady] = useState(false)
      /** 只有用户真的动过才回写服务端，避免首帧把默认值盖掉服务端的存量配置。 */
      const readerFontDirty = useRef(false)
      // ── [t7 视觉主题] ── 阅读底色（磨砂已按用户要求移除）。默认值先本地兜底。
      const [readerBg, setReaderBg] = useState('')
      const [readerSettingsReady, setReaderSettingsReady] = useState(false)
      const textareaRef = useRef(null)
      // ── [t10 · 编辑态 contenteditable] ── 见下方 helper 区的详细注释
      const editorRef = useRef(null)
      /** 输入法组合进行中：期间冻结 draft 更新，否则中文打字每个字母都触发一次保存。 */
      /** 最近一次由我们写进 DOM 的文本，用来区分「外部换文」与「用户输入」。 */
      const editorEcho = useRef('')
      /** 阅读面板本体：滚动挂起等交互靠它捕获。 */
      const readerRef = useRef(null)
      /** 只有用户真的动过设置才回写服务端，避免首帧把默认值盖掉服务端的存量配置。 */
      const readerDirty = useRef(false)
      const renameGuard = useRef({ cancelled: false, done: false })
      const messageTimer = useRef(null)
      // ── [t8 章节导航] ──
      /** 当前电子书的解析结果：{ kind, title, toc, chapters }；null = 不是电子书或还没解析。 */
      const [book, setBook] = useState(null)
      /** 章节面板是否展开。 */
      const [tocOpen, setTocOpen] = useState(false)
      /** 当前定位到的章节 id（滚动联动）。 */
      const [tocActive, setTocActive] = useState('')
      /** 解析失败提示。 */
      const [tocError, setTocError] = useState('')
      /** 大纲轨是否收起。跟 reader-settings 的 tocCollapsed 同步。
       *  初始 true = 与 reader-settings 的默认值一致，避免「先展开一帧再收起」的闪烁。 */
      const [outlineCollapsed, setOutlineCollapsed] = useState(true)

      /** 文档工具条自绘下拉的互斥开关：'' = 全收起；否则是当前打开的那个（font / line / bg）。
       *  docBar 是常量 JSX（不是组件），不能在里面调 hook，所以展开状态必须提到这里。 */
      const [openMenu, setOpenMenu] = useState('')
      const [allFolded, setAllFolded] = useState(false)
      useEffect(() => { setAllFolded(false) }, [openedFile ? openedFile.path : ''])
      /** 容器宽度够不够平铺阅读设置（由容器查询算出来写进 data 属性）。 */
      const doccolRef = useRef(null)
      /** 最近打开列表（来自 reader-settings.recent，时间倒序）。 */
      const [recent, setRecent] = useState([])
      /** 点工具条以外任何地方 → 收起自绘下拉；监听挂在 document 上，卸载时返回的清理函数摘掉。 */
      useEffect(() => {
        if (openMenu === '') return undefined
        const onDocDown = (event) => {
          const target = event && event.target
          if (target && typeof target.closest === 'function' && target.closest('.vpb-bar') !== null) return
          setOpenMenu('')
        }
        document.addEventListener('mousedown', onDocDown)
        return () => document.removeEventListener('mousedown', onDocDown)
      }, [openMenu])
      /**
       * 最近打开列表的同步镜像。
       *
       * 为什么需要 ref：rememberRecent / pruneRecent 都要在**同一个事件里**
       * 读旧值再写新值，而 setState 是异步的 —— 直接读 recent 会是上一帧的值。
       * 用 ref 存一份最新的，读写都走它，state 只负责触发重渲染。
       */
      const recentRef = useRef([])
      /** 文档大纲：从当前文档提取的标题列表 [{ id, title, level, line }]。 */
      const outline = useMemo(() => buildDocOutline(book, doc, mode), [book, doc, mode])
      /** 当前命中的大纲项下标（-1 = 还没定位到）。 */
      const activeIndex = useMemo(() => {
        const i = outline.findIndex((node) => node.id === tocActive)
        return i < 0 ? 0 : i
      }, [outline, tocActive])

      useEffect(() => {
        vaultApiGet('')
          .then((data) => {
            setRoot(data.root)
            setRootDraft(typeof data.root === 'string' ? data.root : '')
          })
          .catch((err) => {
            setRoot(null)
            setError(messageOf(err))
          })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      useEffect(
        () => () => {
          if (messageTimer.current) {
            clearTimeout(messageTimer.current)
            messageTimer.current = null
          }
        },
        [],
      )

      const flashMessage = (text) => {
        setMessage(text)
        if (messageTimer.current) clearTimeout(messageTimer.current)
        messageTimer.current = setTimeout(() => {
          messageTimer.current = null
          setMessage('')
        }, 1600)
      }

      const reloadTree = async (mode) => {
        try {
          /*
           * sortBy 显式带给服务端：刚点完排序时 state 可能还没提交，
           * 用参数传最稳；不传就用当前 state。
           */
          const use = sortModeOf(typeof mode === 'string' ? mode : sortBy)
          const data = await vaultApiGet('/tree?sortBy=' + encodeURIComponent(use))
          const next = Array.isArray(data.tree) ? data.tree : []
          setTree(next)
          // 树刷新后顺手清掉「最近打开」里已经不存在的条目
          pruneRecent(next)
        } catch (err) {
          setError(messageOf(err))
        }
      }

      useEffect(() => {
        if (typeof root === 'string') void reloadTree()
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [root])

      /*
       * 库根改成由顶栏选择器（WorkbenchPage）统一持有后，这里要跟随它。
       * 换根时要清掉选中与草稿 —— 旧路径在新库里不存在，留着会报错。
       */
      const seenRootProp = useRef(typeof props.root === 'string' ? props.root : '')
      useEffect(() => {
        const next = typeof props.root === 'string' ? props.root : ''
        if (next === '' || next === seenRootProp.current) return
        seenRootProp.current = next
        setRoot(next)
        setRootDraft(next)
        setSelected(null)
        setOpenedFile(null)
        setDoc(null)
        setDraft('')
        setExpanded({})
        setTree([])
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [props.root])

      /*
       * 排序方式：设置里存了就用它，没有就用 name。
       *
       * 读设置的那几条 effect 都在读同一个 /settings，这里不再多开一条请求 ——
       * 直接复用下面已有的一次 GET，在里面顺手取 sortBy。
       * 读失败静默用 name：排序不该挡住看文件。
       */
      const sortDirty = useRef(false)

      /*
       * 顶栏 ⟳：refreshTick 由 WorkbenchPage 递增，作用对象是「当前板块」。
       * 首次挂载不重复拉树（上面那条 root effect 已经拉过），只响应增量。
       */
      const seenRefreshTick = useRef(props.refreshTick === undefined ? 0 : props.refreshTick)
      useEffect(() => {
        const tick = props.refreshTick === undefined ? 0 : props.refreshTick
        if (tick === seenRefreshTick.current) return
        seenRefreshTick.current = tick
        if (typeof root !== 'string') return
        void reloadTree()
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [props.refreshTick])

      // 树宽变化后记住（下次进来还是这个宽度）
      useEffect(() => {
        try {
          window.localStorage.setItem('dsh-notes:treeWidth', String(treeWidth))
        } catch {
          /* 存不了就算了 */
        }
      }, [treeWidth])

      // 目录栏宽度变化后记住
      useEffect(() => {
        try {
          window.localStorage.setItem('dsh-notes:tocWidth', String(tocW))
        } catch {
          /* 存不了就算了 */
        }
      }, [tocW])

      /**
       * 大纲收起状态回写。
       *
       * 只在「用户真的拨过」之后写（outlineDirty），否则初始化时那一次
       * setOutlineCollapsed(data.tocCollapsed) 会把默认值 false 又写回去，
       * 等于把用户的收起状态抹掉。这个坑和 readerDirty 是同一类。
       */
      const outlineDirty = useRef(false)
      /** 用户手动收起/展开大纲 —— 置 dirty 后才会回写服务端。 */
      const setOutlineCollapsedByUser = (next) => {
        outlineDirty.current = true
        setOutlineCollapsed(next)
      }
      useEffect(() => {
        if (!outlineDirty.current) return
        void vaultApiPost('/settings', { tocCollapsed: outlineCollapsed }).catch(() => {
          /* 写不进去就只在本次生效，不打扰用户 */
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [outlineCollapsed])

      // ── [t7 视觉主题] 读一次阅读底色偏好（磨砂已移除）。
      // 合并初始化读取：排序 / 底色 / 大纲收起 / 最近打开(固定5条) / 阅读排版一次 GET /settings 完成。
      useEffect(() => {
        let alive = true
        vaultApiGet('/settings')
          .then((data) => {
            if (!alive || !data || typeof data !== 'object') return
            if (typeof data.sortBy === 'string' && !sortDirty.current) {
              const next = sortModeOf(data.sortBy)
              setSortBy((prev) => (prev === next ? prev : next))
            }
            setReaderBg(readerBgOf(data.background))
            setOutlineCollapsed(data.tocCollapsed === true)
            if (Array.isArray(data.recent)) {
              const capped = data.recent.slice(0, 5)
              recentRef.current = capped
              setRecent(capped)
            }
            setReaderFont(readerFontOf(data.fontFamily))
            setReaderFontSize(clampInt(data.fontSize, RF_SIZE_MIN, RF_SIZE_MAX, RF_SIZE_DEFAULT))
            setReaderLine(readerLineOf(data.lineHeight))
          })
          .catch(() => {
            /* 读不到就保持默认值，绝不挡住用户看文件 */
          })
          .then(() => {
            if (!alive) return
            setReaderSettingsReady(true)
            setReaderFontReady(true)
          })
        return () => {
          alive = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      // ── [t4 阅读排版] 把字号/缩放/行距写进共用的动态 style 节点。
      // 字体本身不在这里 —— 它由 .dn-reader 上的 data-rf-font 属性 + 静态 CSS 规则表达，
      // 所以没有任何用户字符串会被拼进 CSS（见 helper 区注释）。
      useEffect(() => {
        syncReaderFontStyle(readerFontCss(readerFontSize, readerLine))
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [readerFontSize, readerLine])

      // ── [t4 阅读排版] 回写服务端。只在用户真的动过之后写，且失败仅提示。
      useEffect(() => {
        if (!readerFontReady || !readerFontDirty.current) return
        void vaultApiPost('/settings', {
          fontFamily: readerFont,
          fontSize: readerFontSize,
          lineHeight: readerLine,
        }).catch(() => {
          flashMessage(t('readerSettingsFailed'))
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [readerFontReady, readerFont, readerFontSize, readerLine])

      // ── [t10 · 编辑态 contenteditable] 内容同步兜底 ──
      // ref 回调只在节点挂载/替换时触发；切字体、切字号、切底色都只是父组件重渲染，
      // 不保证 ref 回调会跑。这里补一个 effect，在编辑态下确保 DOM 内容与 draft 一致。
      // 用 useLayoutEffect 而不是 useEffect：后者在浏览器绘制之后才跑，
      // 会先闪一帧空白再补内容；前者在绘制前同步完成，用户看不到中间态。
      //   · 输入法组合期间不动（否则中文打字被打断）
      //   · DOM 已经等于 draft 就不动（避免无谓重写把光标顶到末尾）
      // 这条是用户实测「编辑模式换字体后正文消失」的修复：以前没有任何 effect 兜底，
      // 一旦 React 重建了节点而 ref 回调没被调用，内容就永久空白。
      useLayoutEffect(() => {
        if (mode !== 'edit') return
        const node = editorRef.current
        if (!node) return
        /* 组合中一律不动 DOM：读节点的 data-composing（2026-11-22 修）。
           原来判 vaultComposing.current，而那个 ref 从没被置过 true，
           于是中文输入法组合期间照样重画，正在组的拼音会被挪走。 */
        if (node.getAttribute('data-composing') === 'true') return
        if (editorToText(node) === draft) return
        editorEcho.current = draft
        /* 走 sync：它会保住当前行与光标，不会把正在打字的行符号藏起来 */
        mdPreview.sync()
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [mode, draft, readerFont, readerFontSize, readerLine, readerBg])


      // ── [t8 章节导航] 当前文件是电子书时解析章节。
      // 只对 txt/mobi/azw3 调 /parse；md 走原来的纯文本阅读，不显示章节入口。
      useEffect(() => {
        let alive = true
        setBook(null)
        setTocError('')
        setTocActive('')
        if (!doc || !doc.path) return undefined
        const path = doc.path
        const lower = path.toLowerCase()
        const isEbook = /\.(txt|mobi|azw3|azw)$/i.test(lower)
        if (!isEbook) return undefined
        vaultApiGet(`/parse?path=${encodeURIComponent(path)}`)
          .then((data) => {
            if (!alive || !data) return
            setBook(data)
          })
          .catch((err) => {
            if (alive) setTocError(err && err.message ? err.message : t('tocParseFailed'))
          })
        return () => {
          alive = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [doc && doc.path])

      /* 文档内查找实现已删（2026-11-23 单模式化）：它遍历 .vp-read 的渲染 DOM，
         而 .vp-read 只存在于阅读态；普通文档不再有阅读态 → 改用浏览器原生 window.find。
         相关 state（docFindOpen / docFindQuery / docFindHits / docFindCursor / docFindInputRef）
         与查找条一并删除。 */

      /** 点章节：滚到该章起始块（精确 DOM 定位，不靠文本猜）。 */
      const jumpToChapter = (chapterId) => {
        const panel = readerRef.current
        if (!panel) return
        const container = panel.querySelector('.vp-read')
        if (!container) return
        // 用 dataset 比对而不是属性选择器：chapterId 形如 "路径/书名.mobi#3"，
        // 含 # 与中文，直接拼进选择器需要转义，容易踩坑。
        const marked = Array.from(container.querySelectorAll('[data-chapter-id]'))
        const target = marked.find((el) => el.getAttribute('data-chapter-id') === chapterId)
        setTocActive(chapterId)
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }
      }

      /**
       * 跳到大纲项。
       *
       * 三种情况定位方式都不同，不能混用：
       *   · 电子书：标题节点带 data-chapter-id，按 id 找元素（复用 jumpToChapter）
       *   · Markdown（编辑态，2026-11-23 单模式化后普通文档恒为编辑态）：
       *     按**标题在源码里的行号**找编辑区里那个 .md-line（行号写在 data-line 上）
       *   · Markdown（阅读态，只剩超长降级这一种）：退回按标题序号找渲染节点
       *
       * ⚠️ Markdown 为什么不用 id：渲染器的 key 是内部计数器，不是标题文本，
       *    跨次渲染会变；用源码行号做匹配最稳。
       */
      const jumpToOutline = (node) => {
        if (!node) return
        if (node.source === 'book') { jumpToChapter(node.id); return }
        const panel = readerRef.current
        if (!panel) return
        setTocActive(node.id)
        /* 编辑态：行号直接写在 .md-line 的 data-line 上，最准 */
        const byLine = typeof node.line === 'number'
          ? panel.querySelector(`.md-line[data-line="${node.line}"]`)
          : null
        const headings = byLine === null ? Array.from(panel.querySelectorAll('.vp-read .v-h')) : []
        const target = byLine === null ? headings[node.ordinal] : byLine
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ block: 'start', behavior: 'smooth' })
        }
      }

      /**
      /**
       * 从最近打开列表里打开一个文件。
       *
       * ⚠️ openFile 收的是「树节点对象」不是路径字符串，而且它内部 catch 掉
       * 所有错误（写成 setError），不会往外抛 —— 所以这里不能用 try/catch
       * 判断成功与否。文件不存在时 openFile 会把 doc 置空并在界面上报错，
       * 用户看得到；这一条先留着，下次刷新库时由 pruneRecent 清掉。
       */
      const openRecent = (item) => {
        if (!item || typeof item.path !== 'string' || item.path === '') return
        void openFile({ path: item.path, name: item.name, type: 'file', image: false })
      }

      /**
       * 记一条「最近打开」。同一路径只留最新，最多 12 条。
       * 写本地 state 之外还要回写服务端 —— 否则关掉面板就丢了。
       */
      const rememberRecent = (path, name) => {
        if (typeof path !== 'string' || path === '') return
        const next = [{ path, name: name || path.split('/').pop(), at: Date.now() }]
          .concat(recentRef.current.filter((row) => row.path !== path))
          .slice(0, 5)
        recentRef.current = next
        setRecent(next)
        void vaultApiPost('/settings', { recent: next }).catch(() => {})
      }

      /**
       * 把「最近打开」里已经不存在的路径剔掉。
       * 什么时候跑：每次目录树刷新后（reloadTree / 打开库）。
       * 判据是当前库的路径集合 —— 文件被删或被改名后，条目自然消失。
       */
      const pruneRecent = (nextTree) => {
        const alive = collectPaths(nextTree)
        const kept = recentRef.current.filter((row) => alive.has(row.path))
        if (kept.length === recentRef.current.length) return
        recentRef.current = kept
        setRecent(kept)
        void vaultApiPost('/settings', { recent: kept }).catch(() => {})
      }
      // ── [t7 视觉主题] 回写服务端。只在用户真的动过之后写，且失败仅提示。
      // 磨砂已移除，只回写底色一个字段（服务端 merge 语义保证不影响 t4 的字体设置）。
      useEffect(() => {
        if (!readerSettingsReady || !readerDirty.current) return
        void vaultApiPost('/settings', {
          background: readerBg,
        }).catch(() => {
          flashMessage(t('readerSettingsFailed'))
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [readerSettingsReady, readerBg])

      const pickRoot = async () => {
        setRootError('')
        try {
          const saved = await vaultApiPost('', { root: rootDraft })
          setRoot(saved.root)
        } catch (err) {
          setRootError(messageOf(err))
        }
      }


      /** 全部展开 / 全部收起：收集树里所有文件夹路径。 */
      /**
       * 摊平后的树：如果顶层只有一个库节点（素材库只扫「素材」一个库），
       * 就把它的 children 提上来 —— 不要「素材」这一层分组。
       *
       * 大王：直接显示素材里面的文件就行，不要这个组。
       *
       * 保持服务端返回结构不变：以后要做三库聚合视图，数据还是那样。
       */
      const MATERIAL_GROUP_ORDER = ['笔记', '电子书', '图片', '视频', '音频']
      const flatTree = useMemo(() => {
        const raw = (tree.length === 1 && tree[0].type === 'dir' && tree[0].library === tree[0].name)
          ? (Array.isArray(tree[0].children) ? tree[0].children : [])
          : tree
        /* 锁定五个固定分组顺序（2026-11-26：笔记→电子书→图片→视频→音频），切排序只影响组内 */
        const rank = (name) => {
          const idx = MATERIAL_GROUP_ORDER.indexOf(name)
          return idx < 0 ? 999 : idx
        }
        return raw.slice().sort((a, b) => rank(a && a.name) - rank(b && b.name))
      }, [tree])

      const collectDirs = (nodes, out) => {
        for (const node of nodes) {
          if (node.type === 'dir') {
            out.push(node.path)
            if (Array.isArray(node.children)) collectDirs(node.children, out)
          }
        }
        return out
      }

      /** 按路径在树里找节点（切页面回来要重新打开原来那个文件用）。 */
      const nodeOfPath = (nodes, path) => {
        for (const node of nodes) {
          if (!node) continue
          if (node.path === path) return node
          if (node.type === 'dir' && Array.isArray(node.children)) {
            const hit = nodeOfPath(node.children, path)
            if (hit) return hit
          }
        }
        return null
      }
      const expandAll = () => {
        const next = {}
        for (const path of collectDirs(flatTree, [])) next[path] = true
        setExpanded(next)
      }
      const collapseAll = () => setExpanded({})
      /* 收起一个目录时，把它下面所有子文件夹的展开状态一起清掉（2026-11-26 大王要求：
         收起分组以后里面的文件夹还各自开着，再展开分组就是一摊散开的子目录，看不出归属）。 */
      const collapseUnder = (node) => {
        const next = {}
        const walk = (item) => {
          if (!item || item.type !== 'dir') return
          next[item.path] = false
          if (Array.isArray(item.children)) item.children.forEach(walk)
        }
        walk(node)
        return next
      }

      /** 是否所有文件夹都已展开（决定那个切换按钮显示「全部展开」还是「全部收起」）。 */
      const allExpanded = useMemo(() => {
        const dirs = collectDirs(flatTree, [])
        return dirs.length > 0 && dirs.every((path) => expanded[path] === true)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [tree, expanded])

      const openFile = async (entry) => {
        if (doc && doc.dirty && doc.path !== entry.path && doc.text !== draft) {
          void vaultApiPost('/file', { path: doc.path, content: draft, expectedMtime: doc.mtime }, 'PUT').catch(() => {})
        }
        setSelected(entry)
        setOpenedFile(entry)
        setConfirmDelete(false)
        // 切文件时清掉上一个文件的历史面板，避免串内容
        setHistory([])
        setHistoryError('')
        setRenaming(false)
        setMoveOpen(false)
        setError('')
        setMessage('')
        if (entry.image) {
          setDoc(null)
          setDraft('')
          return
        }
        /*
         * 视频 / 音频（2026-11-24 大王要求：不在页面里播）。
         * doc 置空，中栏按路径画一张播放卡片；绝不请求 /file —— 那边按文本读，
         * 二进制会被拒成「暂不支持在页面里编辑」，报出来只会让人以为文件坏了。
         */
        if (isPlayablePath(entry.path)) {
          setDoc(null)
          setDraft('')
          return
        }
        try {
          const data = await vaultApiGet(`/file?path=${encodeURIComponent(entry.path)}`)
          setDoc({
            path: entry.path,
            title: vaultTitleOf(entry.path),
            text: data.text,
            mtime: data.mtime,
            dirty: false,
            // 电子书（mobi/azw3）由服务端解析后返回 readOnly，前端据此禁用编辑与保存。
            // 它们是二进制格式，写回会把书写坏。
            readOnly: data.readOnly === true,
          })
          setDraft(data.text)
          setSaveState('idle')
          rememberRecent(entry.path, entry.name)
        } catch (err) {
          setDoc(null)
          setDraft('')
          setError(messageOf(err))
        }
      }

      /*
       * 切到工作台外再切回来：重新打开上次那个文件（2026-11-19 大王要求）。
       *
       * 只在树第一次拉回来时跑一次（restoredRef 闸门）—— 否则用户主动关掉
       * 文件、或换了库根之后，会被这里悄悄又打开一次。
       * 路径不在树里（文件被删 / 换了库根）就静默放弃，不报错打扰。
       */
      const restoredRef = useRef(false)
      /*
       * 恢复用的快照必须在本轮渲染期就抓住（useRef 初值早于所有 effect）：
       * 下面「写回内存」的 effect 会在组件刚挂载时就把 state 初值写回内存，
       * 等恢复逻辑读内存时，记录已经被自己清空了。
       */
      const memoPathAtMount = useRef(typeof BOARD_MEMO.vault.selectedPath === 'string' ? BOARD_MEMO.vault.selectedPath : '')
      useEffect(() => {
        if (restoredRef.current) return
        if (flatTree.length === 0) return
        restoredRef.current = true
        const path = typeof memoPathAtMount.current === 'string' ? memoPathAtMount.current : ''
        if (path === '') return
        const node = nodeOfPath(flatTree, path)
        if (!node || node.type !== 'file') return
        void openFile(node)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [flatTree])

      const saveDoc = async () => {
        if (!doc) return
        setSaveState('saving')
        setError('')
        try {
          const saved = await vaultApiPost('/file', { path: doc.path, content: draft, expectedMtime: doc.mtime }, 'PUT')
          setDoc({ ...doc, text: draft, mtime: saved.mtime, dirty: false })
          setSaveState('saved')
        } catch (err) {
          const text = messageOf(err)
          if (text.includes('外部程序修改')) {
            flashMessage(t('vaultConflict'))
            const fresh = await vaultApiGet(`/file?path=${encodeURIComponent(doc.path)}`)
            setDoc({ ...doc, text: fresh.text, mtime: fresh.mtime, dirty: false })
            setDraft(fresh.text)
            setSaveState('idle')
          } else {
            setSaveState('error')
            setError(text)
          }
        }
      }

      /* 离开时立即落盘：还没写盘的内容比盘上的新就先写一次 */
      useFlushOnLeave(() => {
        if (!doc || doc.text === draft) return
        void saveDoc()
      })

      useEffect(() => {
        if (!doc || !doc.dirty) return
        const timer = setTimeout(() => {
          void saveDoc()
        }, SAVE_DELAY)
        return () => clearTimeout(timer)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [draft])

      const buildImage = (path) => `${VAULT_API}/raw?path=${encodeURIComponent(path)}&tick=${imageTick}`

      /*
       * 把视频 / 音频交给系统播放器（2026-11-24 大王要求）。
       * 走 Host 的 /open-file：那边用 shell 的 open 语义（Windows 是 cmd /c start），
       * 关联到哪个播放器由系统决定，插件本身不依赖任何播放器。
       */
      const openMediaExternally = async (entry) => {
        if (!entry || typeof entry.path !== 'string' || entry.path === '') return
        setError('')
        try {
          await vaultApiPost('/open-file', { path: entry.path })
          flashMessage(t('vaultMediaOpened'))
        } catch (err) {
          setError(t('vaultMediaFailed') + messageOf(err))
        }
      }

      const resolveImage = (src) => {
        const anchor = openedFile || selected
        if (!anchor) return null
        if (/^(https?:|data:)/i.test(src)) return src
        // 已经是插件自己的 API 路径（以 / 开头）→ 原样返回，绝不能再当相对路径拼一次。
        // 电子书内嵌图的 src 就是 /dsh-notes/vault/ebook-asset?...，
        // 之前这里会把它拆开重拼成 /raw?path=电子书%2Fdsh-notes%2F...，导致图片 404。
        if (src.startsWith('/')) return src
        const baseDir = anchor.path.includes('/') ? anchor.path.slice(0, anchor.path.lastIndexOf('/')) : ''
        const parts = (baseDir === '' ? [] : baseDir.split('/')).concat(src.split('/'))
        const out = []
        for (const part of parts) {
          if (part === '' || part === '.') continue
          if (part === '..') out.pop()
          else out.push(part)
        }
        return out.length > 0 ? buildImage(out.join('/')) : buildImage('')
      }

      /* 只有只读文档（电子书等）才会走阅读态，所以这里的 mode === 'read' 等价于
         doc.readOnly === true；普通文档恒为编辑态，不再渲染这套 Markdown 块
         （2026-11-23 单模式化，大王定案「只保留电子书的阅读态」）。 */
      const blocks = useMemo(
        () => (mode === 'read' && doc ? renderVaultMarkdown(doc.text, resolveImage) : null),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [mode, doc, imageTick, selected],
      )

      // ── [章节导航] 电子书按章渲染 + 目录页可点击跳转 ──────────────────────
      // 为什么这么做（而不是只靠标题文本匹配块）：
      //   ① 段落会被 renderVaultMarkdown 合并（连续非空行并成一个 <p>），
      //      「按 blocks 数累加块下标」必然错位 —— 这是点击没反应的第一版原因；
      //   ② 目录页正文里包含**所有**章节名，全局文本匹配会跳错章。
      // 打 data-chapter-id 标记后跳转是精确的 DOM 定位，且**不改变
      // .vp-read > .v-* 的结构**，因此 t5 划线的块定位契约不受影响。

      /** 归一化：去掉 md 标记与所有空白，用于目录项 ↔ 章节标题的比对。
       *  实测这本 mobi 的目录项与章节标题并非完全相等（如目录写
       *  「…存在论分析」而章节标题是「…存在论分析7」，页码混进了标题），
       *  所以下面还要做双向前缀匹配。 */
      const normTocText = (value) =>
        String(value || '')
          .replace(/[*_`#>\[\]()!]/g, '')
          .replace(/\s+/g, '')
          .trim()

      /** 判断某一章是不是「目录页」：标题或首个非空块里出现「目录」。 */
      const isTocChapter = (chapter) => {
        if (!chapter) return false
        if (normTocText(chapter.title).includes('目录')) return true
        const first = (chapter.blocks || []).find((line) => String(line).trim() !== '')
        return first ? normTocText(first).includes('目录') : false
      }

      /** 给一个目录项文本找它指向的章节（排除目录章自己）。 */
      const findTocTarget = (text, selfId) => {
        if (text.length < 2) return null
        return (
          (book.chapters || []).find((candidate) => {
            if (candidate.id === selfId) return false
            const title = normTocText(candidate.title)
            if (title.length < 2) return false
            return title === text || title.startsWith(text) || text.startsWith(title)
          }) || null
        )
      }

      const chapterNodes = useMemo(() => {
        if (mode !== 'read' || !doc || !book || !Array.isArray(book.chapters) || book.chapters.length === 0) return null
        const out = []
        for (const chapter of book.chapters) {
          // ── 目录页：逐行渲染，能对上章节的行做成可点击 ──
          // 必须逐行拆开渲染：renderVaultMarkdown 会把连续非空行合并成一个 <p>，
          // 那样整页变成一大段纯文本，没法逐项点击。
          if (isTocChapter(chapter)) {
            const lines = chapter.blocks || []
            lines.forEach((line, i) => {
              const text = normTocText(line)
              const target = text === '' ? null : findTocTarget(text, chapter.id)
              const props = { key: `${chapter.id}#${i}` }
              if (i === 0) props['data-chapter-id'] = chapter.id
              if (target) {
                props.className = 'v-p v-toc-link'
                props.onClick = () => jumpToChapter(target.id)
                props.title = t('tocJumpTo')
                props.role = 'link'
                props.tabIndex = 0
                props.onKeyDown = (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    jumpToChapter(target.id)
                  }
                }
              } else {
                props.className = 'v-p v-toc-plain'
              }
              out.push(h('p', props, vaultInlineNodes(line, `${chapter.id}#${i}`)))
            })
            continue
          }
          // ── 普通章节：常规渲染 ──
          const nodes = renderVaultMarkdown(chapter.blocks.join('\n'), resolveImage)
          if (!Array.isArray(nodes)) continue
          nodes.forEach((node, i) => {
            if (!node || typeof node !== 'object') {
              out.push(node)
              return
            }
            // ★ 必须重发 key：renderVaultMarkdown 的 nextKey 是**函数内局部**计数器，
            //   每次调用都从 b0 重新开始。把多章节点展平进同一个数组后，
            //   不重发 key 就会「每章都是 b0/b1/b2…」，React 遇到重复 key 会渲染错乱。
            const props = { key: `${chapter.id}#${i}` }
            // 每章第一个块挂章节标记：跳转时定位到「这一章从哪里开始」
            if (i === 0) props['data-chapter-id'] = chapter.id
            out.push(React.cloneElement(node, props))
          })
        }
        return out.length > 0 ? out : null
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [mode, doc, book, imageTick, selected])

      /** 阅读区最终渲染的内容：电子书用分章节点，其余用整篇 blocks。 */
      const readNodes = chapterNodes || blocks

      /**
       * 素材库在库内的根目录名。
       *
       * 素材库现在只显示「素材」这一个库（文案台/写作台各管自己的目录），
       * 所以「没选中任何东西」时的落点就是 素材\，不能再是库根本身 ——
       * 库根不在三库内，服务端守卫会拒。
       */
      const MATERIAL_ROOT = '素材'
      /*
       * 素材库分类名（与 Host 侧 material-groups.js 的 MATERIAL_GROUPS 一致）：
       * 视频 / 音频 / 图片 / 笔记 / 电子书。新建的 md 一律落「笔记」，
       * 导入的其它类型由服务端按后缀归位（2026-11-22 大王要求）。
       */
      const MATERIAL_NOTE_GROUP = '笔记'
      /*
       * 五个固定分类（2026-11-22 大王要求：做成写作区「正文 / 设定」那样的固定分组）。
       * 它们是结构不是内容：不能改名、不能删除，右键只有「复制路径」；
       * 真被删了服务端下一轮 ensureMaterialGroups 也会补回来。
       * 顺序就是界面顺序，和 Host 侧 MATERIAL_GROUPS 必须一致。
       */
      const MATERIAL_GROUPS = ['笔记', '电子书', '图片', '视频', '音频']
      /** 判断某个路径是不是素材库的固定分类（只认 素材\分类 这一层）。 */
      const isMaterialGroupPath = (path) => {
        if (typeof path !== 'string') return false
        const parts = path.split('/')
        return parts.length === 2 && parts[0] === MATERIAL_ROOT && MATERIAL_GROUPS.includes(parts[1])
      }

      /** 某个目录下已用的名字（给新建项取不撞车的默认名）。dirPath 为空时取顶层。 */
      const namesInDir = (dirPath) => {
        const out = new Set()
        const walk = (nodes) => {
          for (const node of nodes) {
            if (dirPath === '') { out.add(node.name); continue }
            if (node.path === dirPath) {
              for (const child of node.children || []) out.add(child.name)
              return
            }
            if (node.type === 'dir' && Array.isArray(node.children)) walk(node.children)
          }
        }
        walk(tree)
        return out
      }

      /**
       * 新建文件 / 文件夹（2026-11-24 大王要求改）：
       * 点了 ＋ 不再立刻建出来 —— 先在落点目录里出一行空的命名框，
       * 写名字回车才真的建；留空（或按 Esc / 点到别处）就什么都不创建。
       * 防的就是「手一滑多点两下，磁盘上多出两个「新建文件夹」」这种误触。
       *
       * 落点规则不变（2026-11-22 大王要求：新建文件夹只能落到五个固定分类下面）：
       *  · 新建文件夹 → 只能用分类行右侧的 ＋ 指定落点；没指定就默认「笔记」。
       *    绝不再落到素材根层，那样会冒出一个不属于任何分类的孤儿目录。
       *  · 新建文件 → 选中文件夹里面 / 选中文件所在目录 / 素材根
       *    （根层的文件由服务端按后缀归位，md 归「笔记」）。
       */
      const askCreate = (kind, targetDir) => {
        if (root === '') { setError(t('assistNeedWorkspace')); return }
        const isDir = kind === 'dir'
        const pickedDir = selected
          ? selected.type === 'dir'
            ? selected.path
            : selected.path.includes('/')
              ? selected.path.slice(0, selected.path.lastIndexOf('/'))
              : MATERIAL_ROOT
          : MATERIAL_ROOT
        /* 2026-11-26：file 分支也认 targetDir —— 固定分组 ＋ 的「新建文件」按选中项传落点。
         * 没传才回落到 pickedDir（老行为：跟着选中走）。 */
        const wanted = typeof targetDir === 'string' && targetDir !== '' ? targetDir : ''
        const dir = isDir
          ? (wanted !== '' ? wanted : `${MATERIAL_ROOT}/${MATERIAL_NOTE_GROUP}`)
          : (wanted !== '' ? wanted : pickedDir)
        const nameDir = !isDir && dir === MATERIAL_ROOT ? `${MATERIAL_ROOT}/${MATERIAL_NOTE_GROUP}` : dir
        /* 落点目录展开，否则那行命名框在收起的目录里看不见 */
        if (nameDir !== '') setExpanded((prev) => ({ ...prev, [nameDir]: true }))
        setConfirmDelete(false)
        setMoveOpen(false)
        setCtxMenu(null)
        setRenaming(false)
        /* 2026-11-24 大王要求：命名框预填默认名，但要用户点「确定」或回车才落盘。 */
        setCreatePending({ kind, dir: nameDir, value: isDir ? t('vaultNewDir') : t('vaultNewFile') })
      }

      /** 取消新建：命名框收掉，磁盘上什么都没发生。 */
      const cancelCreate = () => { setCreatePending(null) }

      /**
       * 提交新建：按命名框里写的名字真的建出来。
       * 名字为空 = 什么都不建 —— 这是本次防呆的核心。
       */
      const commitCreate = async () => {
        const pending = createPending
        if (pending === null) return
        const typed = String(pending.value || '').replace(/[\\/:*?"<>|]/g, '').trim()
        if (typed === '') { setCreatePending(null); return }
        /* 先把命名框留着：建失败时用户还能改个名字重试（成功那一路才收掉） */
        const isDir = pending.kind === 'dir'
        const ext = isDir ? '' : '.md'
        /* 同名就往后加序号，绝不覆盖已有条目 */
        const taken = namesInDir(pending.dir)
        let name = typed
        let n = 2
        while (taken.has(name + ext)) { name = typed + ' ' + n; n += 1 }
        let path = pending.dir === '' ? name + ext : `${pending.dir}/${name}${ext}`
        try {
          const created = isDir
            ? await vaultApiPost('/mkdir', { path })
            : await vaultApiPost('/newfile', { path })
          /* 真实落点以服务端返回的 path 为准（素材根层的新文件会被按后缀归位） */
          if (created && typeof created.path === 'string' && created.path !== '') path = created.path
          await reloadTree()
          const parentDir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
          if (parentDir !== '') setExpanded((prev) => ({ ...prev, [parentDir]: true }))
          const fileName = path.includes('/') ? path.slice(path.lastIndexOf('/') + 1) : path
          const entry = { path, name: fileName, type: isDir ? 'dir' : 'file', image: false }
          if (isDir) {
            setSelected(entry)
            setExpanded((prev) => ({ ...prev, [path]: true }))
          } else {
            await openFile(entry)
          }
          setCreatePending(null)
        } catch (err) {
          setError(messageOf(err))
        }
      }

      /**
       * 新建命名行（2026-11-24 大王要求：所有新建都要「确认 / 取消」）。
       *
       * 输入框预填默认名，但只有点「确定」或按回车才真的建；点「取消」、按 Esc
       * 或者留空就什么都不发生 —— 磁盘上一个字节都不写。
       */
      const createRow = (depth) => {
        if (createPending === null) return null
        const isDir = createPending.kind === 'dir'
        return h(
          'div',
          { key: '__create__', className: 'vp-tree-row vp-tree-row-edit', style: { paddingLeft: `${(isDir ? 6 : 22) + depth * 14}px` } },
          h('span', { className: 'vp-tree-icon' }, h(BoardIcon, { name: isDir ? 'folder' : 'fileText', className: 'wb-ic' })),
          h('input', {
            className: 'vp-tree-input',
            autoFocus: true,
            value: createPending.value,
            placeholder: t('vaultNamePrompt'),
            'aria-label': t('vaultNamePrompt'),
            onClick: (event) => event.stopPropagation(),
            onChange: (event) => setCreatePending({ ...createPending, value: event.target.value }),
            onKeyDown: (event) => {
              if (event.key === 'Enter') { event.preventDefault(); void commitCreate() }
              else if (event.key === 'Escape') { event.preventDefault(); cancelCreate() }
            },
          }),
          h('button', {
            type: 'button',
            className: 'vp-newrow-go',
            onClick: (event) => { event.preventDefault(); event.stopPropagation(); void commitCreate() },
          }, t('ok')),
          h('button', {
            type: 'button',
            className: 'vp-newrow-x',
            onClick: (event) => { event.preventDefault(); event.stopPropagation(); cancelCreate() },
          }, t('cancel')),
        )
      }

      const deleteSelected = async () => {
        /* 三个固定库与素材库五个固定分类都不可删除 */
        if (selected && (isFixedLib(selected.path) || isMaterialGroupPath(selected.path))) { setConfirmDelete(false); setError(t('vaultLibFixed')); return }
        if (!selected) return
        try {
          const removedPath = selected.path
          await vaultApiPost('/delete', { path: removedPath })
          setConfirmDelete(false)
          setSelected(null)
          if (openedFile && (openedFile.path === removedPath || openedFile.path.startsWith(removedPath + '/'))) {
            setOpenedFile(null)
            setDoc(null)
            setDraft('')
          }
          await reloadTree()
          setImageTick((tick) => tick + 1)
        } catch (err) {
          setError(messageOf(err))
        }
      }

      /** 拆出「主名 + 后缀」：文件改名只让改主名，后缀固定不动（避免把 .md 改掉）。 */
      const splitExt = (name, isDir) => {
        if (isDir) return { base: name, ext: '' }
        const dot = name.lastIndexOf('.')
        if (dot <= 0) return { base: name, ext: '' }
        return { base: name.slice(0, dot), ext: name.slice(dot) }
      }

      /**
       * 开始改名。
       *
       * 接受可选 node：右键菜单里要用它，因为 setSelected 是异步的，
       * 菜单项被点的那一刻 selected 可能还是旧值（会改错文件）。
       */
      const startRename = (node) => {
        const target = node || selected
        if (!target) return
        if (isFixedLib(target.path) || isMaterialGroupPath(target.path)) {
          setError(t('vaultLibFixed'))
          return
        }
        renameGuard.current = { cancelled: false, done: false }
        renameTargetRef.current = target
        setRenameDraft(splitExt(target.name, target.type === 'dir').base)
        setRenameError('')
        setRenaming(true)
      }

      const commitRename = async () => {
        /* 三个固定库不可改名 —— 它们的位置被整套数据模型依赖 */
        const target = renameTargetRef.current || selected
        if (target && isFixedLib(target.path)) { setRenaming(false); return }
        if (!target) return
        if (renameGuard.current.done) return
        renameGuard.current.done = true
        const { base, ext } = splitExt(target.name, target.type === 'dir')
        const typed = renameDraft.trim()
        // 用户输入里若自己带了后缀就不再重复加
        const finalBase = typed.endsWith(ext) && ext !== '' ? typed.slice(0, typed.length - ext.length) : typed
        const name = `${finalBase}${ext}`
        if (name === '' || name === target.name) {
          setRenaming(false)
          return
        }
        try {
          await vaultApiPost('/rename', { path: target.path, name })
          setRenaming(false)
          await reloadTree()
          setImageTick((tick) => tick + 1)
          /*
           * 改名成功后选中改后的那一项（2026-11-19）：
           * 原来这里 setSelected(null)，新建后立刻改名就会把右侧清空，
           * 用户刚看到标题就没了。
           */
          const parent = target.path.includes('/')
            ? target.path.slice(0, target.path.lastIndexOf('/') + 1)
            : ''
          const renamed = { path: parent + name, name, type: target.type, image: target.image === true }
          if (renamed.type === 'dir') {
            setSelected(renamed)
            if (openedFile && openedFile.path.startsWith(target.path + '/')) {
              const nextPath = renamed.path + openedFile.path.slice(target.path.length)
              await openFile({ ...openedFile, path: nextPath })
            }
          } else if (openedFile && openedFile.path === target.path) {
            await openFile(renamed)
          } else {
            setSelected(renamed)
          }
        } catch (err) {
          renameGuard.current.done = false
          setRenameError('')
          setError(messageOf(err))
          /* 2026-11-24 修：改名失败（同名、路径不合法、Host 报错）时原来只报错不退出输入态，
             输入框会一直挂着，用户以为界面卡死。失败也要把输入条收回去。 */
          setRenaming(false)
        }
      }

      /** Esc 取消：标一下，避免紧接着的失焦又把改名提交了。 */
      const cancelRename = () => {
        renameGuard.current.cancelled = true
        setRenaming(false)
      }

      const refreshHistory = async () => {
        if (!openedFile || openedFile.type === 'dir') return
        setHistoryError('')
        try {
          const data = await vaultApiGet(`/snapshots?path=${encodeURIComponent(openedFile.path)}`)
          setHistory(Array.isArray(data.items) ? data.items : [])
        } catch (err) {
          setHistoryError(messageOf(err))
        }
      }

      /*
       * 打开「历史版本」下拉时才去拉列表（2026-11-19）：
       * 四个阅读设置下拉 + 历史版本共用同一个 openMenu，
       * 所以这里盯 openMenu 而不是盯某个按钮的点击事件。
       */
      useEffect(() => {
        if (openMenu !== 'history') return undefined
        void refreshHistory()
        return undefined
      }, [openMenu, openedFile])

      // ── 全库搜索（200ms 防抖 + 请求序号丢弃过期响应） ─────────────────────────
      const searchTimerRef = useRef(null)
      const searchSeqRef = useRef(0)
      useEffect(() => () => {
        if (searchTimerRef.current !== null) clearTimeout(searchTimerRef.current)
      }, [])

      const runSearch = async (value) => {
        const seq = ++searchSeqRef.current
        const keyword = (value === undefined ? query : value).trim()
        if (keyword === '') {
          setSearching(false)
          setSearchError('')
          setResults([])
          return
        }
        setSearching(true)
        setSearchError('')
        try {
          const data = await vaultApiGet(`/search?scope=${encodeURIComponent('素材')}&q=${encodeURIComponent(keyword)}`)
          if (seq !== searchSeqRef.current) return
          setResults(Array.isArray(data.items) ? data.items : [])
        } catch (err) {
          if (seq !== searchSeqRef.current) return
          setSearchError(messageOf(err))
        }
      }

      const scheduleSearch = (value) => {
        if (searchTimerRef.current !== null) {
          clearTimeout(searchTimerRef.current)
          searchTimerRef.current = null
        }
        if (String(value || '').trim() === '') {
          void runSearch('')
          return
        }
        searchTimerRef.current = setTimeout(() => {
          searchTimerRef.current = null
          void runSearch(value)
        }, 200)
      }

      // ── 移动（拖拽或按钮）──────────────────────────────────────────────────
      const moveEntryTo = async (path, targetDir) => {
        try {
          await vaultApiPost('/move', { path, targetDir })
          flashMessage(t('vaultMoved'))
          await reloadTree()
        } catch (err) {
          setError(messageOf(err))
        }
      }

      const restoreSnapshot = async (name) => {
        const target = openedFile || selected
        if (!target) return
        /* 与文案区/写作区保持一致：恢复是不可撤销的覆盖，先问一句 */
        if (!(await confirmDialog(t('vaultSnapshotRestoreConfirm'), { danger: true }))) return
        try {
          const saved = await vaultApiPost('/snapshot-restore', { path: target.path, name })
          const fresh = await vaultApiGet(`/file?path=${encodeURIComponent(target.path)}`)
          setDoc({ path: target.path, title: vaultTitleOf(target.path), text: fresh.text, mtime: fresh.mtime, dirty: false })
          setDraft(fresh.text)
          flashMessage(t('vaultSnapshotRestored'))
          await refreshHistory()
        } catch (err) {
          setHistoryError(messageOf(err))
        }
      }

      // ── [t10 · 编辑态 contenteditable] ────────────────────────────────────
      //
      // 方案 B：编辑区用 contenteditable 替代 textarea，但 **磁盘仍存 md 原文**。
      // 三条不可协商的底线（t3 契约 §4.3，违反会崩）：
      //   1. draft 必须是 string —— 防抖(依赖 [draft]) / saveDoc /
      //      onBlur / 手动保存按钮 disabled 五处全靠它
      //   2. 严禁 md↔HTML 转换 —— 会毁掉全库搜索、复制全文、发送到对话、
      //      83 个既有文件与 Obsidian 生态（t1 §2.4）
      //   3. DOM 里只出现 <br>，不产生 <div>/<span>/样式节点 —— 保证
      //      dom → md 是纯文本逆转，不引入富文本格式

      /**
       * contenteditable 的 DOM → md 原文。
       *
       * 编辑器 CSS 用 white-space: pre-wrap，所以我们直接存带真实 \n 的文本节点，
       * 不预先拆 <div> —— 这样 md 的空行、列表缩进、代码块缩进全部原样保留。
       * 浏览器在回车时可能插入 <br> 或 <div>，这里统一翻回 \n。
       */
      /* 图片行的地址解析（2026-11-24 粘贴图片）：把 ![](路径) 里的路径换成本地 /raw 地址。 */
      const docImageSrc = previewImageSrcOf(doc ? doc.path : '', imageTick)
      const textToEditor = (node, text) => {
        if (!node) return
        mdPaintEditor(node, String(text).replaceAll('\u00a0', ' '), -1, null, docImageSrc)
      }
      const readSelection = () => readSelectionIn(editorRef.current)
      const setCaret = (node, offset) => setCaretIn(node, offset, draft)
      
      /* 编辑态实时预览（2026-11-19 大王要求）：非当前行隐藏 md 符号但保留效果，
         当前行显示符号；删掉符号效果同步消失。三处编辑器共用同一个 hook。 */
      const mdPreview = useMdPreview({
        editorRef,
        draft,
        setDraft,
        editorToText,
        onDirty: () => setDoc((current) => (current ? { ...current, dirty: true } : current)),
        uploadImage: uploadPastedImage,
        onInsertImage: (sel) => {
          void pickImageFromVault((rel, name) => {
            const alt = String(name || 'image').replace(/\.[^.]+$/, '')
            const snippet = '![' + alt + '](' + rel + ')'
            setDraft((prev) => insertImageSnippet(prev, snippet, sel))
            setDoc((current) => (current ? { ...current, dirty: true } : current))
            setImageTick((tick) => tick + 1)
          }, (err) => setError(t('imagePasteFailed') + messageOf(err)))
        },
        imageSrc: docImageSrc,
        readOnly: doc !== null && doc.readOnly === true,
        t,
        onError: (err) => { setError(t('imagePasteFailed') + messageOf(err)); setImageTick((tick) => tick + 1) },
      })

      /** 在编辑框里插入/包裹格式标记。 */
      const applyFormat = (kind) => {
        const el = textareaRef.current
        if (!el) return
        // contenteditable 没有 selectionStart/End，改用 Range 换算成同样的字符串偏移，
        // 后面的逻辑完全沿用原先的字符串拼接（结果仍是改 draft 这个 string）。
        const picked = readSelection() || { start: 0, end: 0 }
        const start = picked.start
        const end = picked.end
        const value = draft
        const selectedText = value.slice(start, end)
        let next = value
        let caret = start
        if (kind === 'bold') {
          const text = selectedText || t('vaultFormatBoldSample')
          next = `${value.slice(0, start)}**${text}**${value.slice(end)}`
          caret = start + 2 + text.length
        } else if (kind === 'heading') {
          const lineStart = value.lastIndexOf('\n', start - 1) + 1
          next = `${value.slice(0, lineStart)}## ${value.slice(lineStart)}`
          caret = start + 3
        } else if (kind === 'todo') {
          const lineStart = value.lastIndexOf('\n', start - 1) + 1
          next = `${value.slice(0, lineStart)}- [ ] ${value.slice(lineStart)}`
          caret = start + 6
        } else if (kind === 'code') {
          const text = selectedText || t('vaultFormatCodeSample')
          next = `${value.slice(0, start)}\`${text}\`${value.slice(end)}`
          caret = start + 1 + text.length
        } else if (kind === 'list') {
          const lineStart = value.lastIndexOf('\n', start - 1) + 1
          next = `${value.slice(0, lineStart)}- ${value.slice(lineStart)}`
          caret = start + 2
        }
        setDraft(next)
        setDoc((current) => (current ? { ...current, dirty: true } : current))
        // 由 draft → DOM 的 effect 负责重画；这里只把光标摆到新位置。
        requestAnimationFrame(() => {
          if (!editorRef.current) return
          textToEditor(editorRef.current, next)
          editorEcho.current = next
          editorRef.current.focus()
          setCaret(editorRef.current, caret)
        })
      }

      const sendToChat = () => {
        if (!doc) return
        const service = ctx && typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined
        if (!service || typeof service.startSession !== 'function') return
        try {
          service.startSession(undefined, { prompt: doc.text })
        } catch {
          setError('send failed')
        }
      }

      const copyDoc = async () => {
        if (!doc) return
        const ok = await writeClipboard(doc.text)
        if (ok) flashMessage(t('copied'))
      }

      /**
       * 复制某个节点的绝对路径（库根 + 相对路径）。
       *
       * 2026-11-22 大王要求：入口从标题行那一栏挪进左栏右键菜单，
       * 并且文件夹也要能复制 —— 所以从「只认 doc」改成按节点，不传时退回当前选中项。
       */
      const copyNodePath = async (node) => {
        const target = node || selected
        if (!target || typeof target.path !== 'string' || target.path === '') return
        const ok = await writeClipboard(absolutePathOf(root, target.path))
        if (ok) flashMessage(t('vaultPathCopied'))
      }
      const copyNodeFile = async (node) => {
        const target = node || selected
        if (!target || typeof target.path !== 'string' || target.path === '') return
        try {
          await copyFileToSystemClipboard(target.path)
          flashMessage(t('vaultFileCopied'))
        } catch (err) {
          setError(t('vaultCopyFileFailed') + messageOf(err))
        }
      }

      /**
       * 打开「移动到…」选择器：列出**素材库内**的可选目录。
       *
       * 首项从「库根目录」改成「素材库根」：
       *   · 素材库现在只显示 素材\ 这一个库，库根不是它的合法落点
       *   · 服务端 assertTargetDir 会拒空串（库根不在三库内）
       * 所以首项的 path 必须是 素材，而不是空串。
       */
      /** 打开「移动到…」；接受可选 node（右键菜单用，理由同 startRename）。 */
      const openMovePicker = (node) => {
        const target = node || selected
        if (!target) return
        const dirs = [{ path: MATERIAL_ROOT, name: t('vaultMoveRoot'), depth: 0 }]
        const walk = (nodes, depth) => {
          for (const node of nodes) {
            if (node.type !== 'dir') continue
            dirs.push({ path: node.path, name: node.name, depth })
            if (Array.isArray(node.children)) walk(node.children, depth + 1)
          }
        }
        walk(tree, 1)
        // 排除自己（不能移到自己里）和自己的子目录
        const blocked = (dirPath) => dirPath === target.path || dirPath.startsWith(`${target.path}/`)
        // 当前位置（父目录）：标出来，别让人误点
        const parentOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : MATERIAL_ROOT)
        const currentDir = parentOf(target.path)
        setMoveTargets(
          dirs.filter((dir) => !blocked(dir.path)).map((dir) => ({ ...dir, current: dir.path === currentDir })),
        )
        setMoveOpen(true)
      }

      const doMove = async (targetDir) => {
        if (!selected) return
        const movedPath = selected.path
        setMoveOpen(false)
        await moveEntryTo(movedPath, targetDir)
        setSelected(null)
        if (openedFile && (openedFile.path === movedPath || openedFile.path.startsWith(movedPath + '/'))) {
          setOpenedFile(null)
          setDoc(null)
          setDraft('')
        }
      }

      /*
       * findSiblings() 与 reorder() 都已删：
       * （原来这里有一条 JSDoc 是 findSiblings 的说明，一并清掉了）
       * 它们只服务原来的 ↑ ↓「同类型内上移/下移」按钮，按钮已按大王要求移除。
       * 排序改用「排序下拉」（名称 / 日期 / 体积），那个还在。
       * 服务端 /order 与 /order-reset 路由保留，拖拽排序之类以后用得上。
       */
      /*
       * reorder() 已删：它只服务 ↑ ↓ 那两个按钮，按钮移除了就没有调用方。
       * 自定义顺序的服务端路由（/order）保留 —— 拖拽排序之类以后要用得上。
       */

      /**
       * 排序下拉点外面收起。
       *
       * 用 mousedown 而不是 click：click 会在按钮自己的 onClick 之后才触发，
       * 点一下按钮「开了又立刻被这里关掉」，看着像没反应。
       */
      useEffect(() => {
        if (!sortOpen) return undefined
        const onDown = (event) => {
          const node = event.target
          if (node && typeof node.closest === 'function' && node.closest('.vp-sortwrap')) return
          setSortOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        return () => {
          document.removeEventListener('mousedown', onDown)
        }
      }, [sortOpen])

      /**
       * 切换排序：改 state → 记到设置 → 立刻用新方式重拉树。
       *
       * 顺序不能反：先 await 设置再用新值拉树，否则网络慢时会出现
       * 「列表已是新顺序、下次刷新又跳回去」。
       */
      const changeSort = async (mode) => {
        const next = sortModeOf(mode)
        sortDirty.current = true
        setSortBy(next)
        setSortOpen(false)
        try {
          await vaultApiPost('/settings', { sortBy: next })
        } catch {
          /* 存不进去只在本次生效，不打扰用户 */
        }
        await reloadTree(next)
      }

      /* 同级文件夹拖拽排序（2026-11-26：只排五个固定分类下的文件夹，不排固定分类与文件） */
      const [dragFolder, setDragFolder] = useState(null)
      const [dropHint, setDropHint] = useState(null)
      const parentDirOf = (p) => {
        if (typeof p !== 'string') return ''
        const idx = p.lastIndexOf('/')
        return idx < 0 ? '' : p.slice(0, idx)
      }
      const siblingDirNamesIn = (nodes, parentPath) => {
        for (const item of nodes || []) {
          if (!item || item.type !== 'dir') continue
          if (item.path === parentPath) {
            return (item.children || []).filter((child) => child && child.type === 'dir').map((child) => child.name)
          }
          const hit = siblingDirNamesIn(item.children, parentPath)
          if (hit !== null) return hit
        }
        return null
      }
      const reorderVaultFolder = async (dragPath, targetPath, pos) => {
        const parent = parentDirOf(dragPath)
        if (parent === '' || parent !== parentDirOf(targetPath) || dragPath === targetPath) return
        const siblings = siblingDirNamesIn(tree, parent)
        if (!Array.isArray(siblings) || siblings.length < 2) return
        const dragName = dragPath.slice(parent.length + 1)
        const targetName = targetPath.slice(parent.length + 1)
        const without = siblings.filter((name) => name !== dragName)
        const at = without.indexOf(targetName)
        if (at < 0) return
        without.splice(pos === 'after' ? at + 1 : at, 0, dragName)
        try {
          await vaultApiPost('/order', { parent, names: without })
          await reloadTree()
        } catch (err) {
          setError(messageOf(err))
        }
      }

      /** 清掉自定义顺序，回到「文件夹在前 + 名称升序」。 */
      const resetOrder = async () => {
        try {
          await vaultApiPost('/order-reset', { parent: MATERIAL_ROOT })
          await reloadTree()
        } catch (err) {
          setError(messageOf(err))
        }
      }

      /**
       * 分组 ＋ 的落点（2026-11-26 大王要求）：
       * 选中了本分组内的文件夹 → 就建在它里面；选中了本分组内的文件 → 建在它的父目录；
       * 什么都没选、或选的是别的分组 → 建在本分组根目录。
       */
      const createDirInGroup = (groupPath) => {
        const base = typeof groupPath === 'string' ? groupPath : ''
        if (selected === null || typeof selected.path !== 'string' || selected.path === '') return base
        const path = selected.path
        if (path !== base && !path.startsWith(base + '/')) return base
        if (selected.type === 'dir') return path
        const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
        return parent === '' ? base : parent
      }

      /**
       * 点树里的空白处（2026-11-26 大王要求）：取消选中，回到根目录新建。
       * 有没保存的改动先落盘再清选中 —— 否则自动保存的定时器会拿着旧 doc 写回。
       */
      const clearVaultPick = () => {
        const finish = () => {
          setSelected(null)
          setOpenedFile(null)
          setDoc(null)
          setDraft('')
          setError('')
          setMessage('')
          setSaveState('idle')
          setHistory([])
          setHistoryError('')
          setConfirmDelete(false)
          setRenaming(false)
          setMoveOpen(false)
          setCtxMenu(null)
          setCreateMenu(null)
          setCreatePending(null)
        }
        if (doc && doc.text !== draft) { void saveDoc().then(finish, finish) } else finish()
      }

      /**
       * 右键打开节点菜单。
       *
       * 顺带把该节点设为选中 —— 菜单里的「重命名」「删除」都靠 selected 定位，
       * 不设的话会出现「右键了 A、操作了 B」的错位。
       */
      const openCtxMenu = (event, node) => {
        event.preventDefault()
        event.stopPropagation()
        setSelected(node)
        setConfirmDelete(false)
        setRenaming(false)
        setMoveOpen(false)
        /* 菜单大约 180x150，贴边时往回收，别跑出视口 */
        const menuW = 190
        const menuH = 212
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1920
        const vh = typeof window !== 'undefined' ? window.innerHeight : 1080
        const x = Math.min(event.clientX, Math.max(8, vw - menuW - 8))
        const y = Math.min(event.clientY, Math.max(8, vh - menuH - 8))
        setCtxMenu({ node, x, y })
      }

      /* 点任何地方 / 按 Esc / 滚动 → 关掉右键菜单 */
      useEffect(() => {
        if (!ctxMenu) return undefined
        const close = () => setCtxMenu(null)
        const onKey = (event) => { if (event && event.key === 'Escape') close() }
        document.addEventListener('mousedown', close)
        document.addEventListener('keydown', onKey)
        document.addEventListener('scroll', close, true)
        return () => {
          document.removeEventListener('mousedown', close)
          document.removeEventListener('keydown', onKey)
          document.removeEventListener('scroll', close, true)
        }
      }, [ctxMenu])

      /* 点别处 / 按 Esc / 滚动 → 关掉分组 ＋ 的下拉 */
      useEffect(() => {
        if (createMenu === null) return undefined
        const onDown = (event) => {
          const node = event.target
          if (node && typeof node.closest === 'function'
            && (node.closest('.vp-group-add') !== null || node.closest('.vp-newdrop') !== null)) return
          setCreateMenu(null)
        }
        const onKey = (event) => { if (event && event.key === 'Escape') setCreateMenu(null) }
        const onScroll = () => setCreateMenu(null)
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        document.addEventListener('scroll', onScroll, true)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
          document.removeEventListener('scroll', onScroll, true)
        }
      }, [createMenu])

      /**
       * 素材库固定分类行（2026-11-22 大王要求）。
       *
       * 样式对齐写作区的分组标题行：折叠箭头 + 名称 + 条目数 + 右侧 ＋。
       * 为什么用 div 而不是 button：里面还要放一个 ＋ 按钮，button 套 button 是非法结构，
       * 点 ＋ 会连带触发整行的折叠（写作区 正文 / 设定 也是这么处理的）。
       */
      const materialGroupNode = (node, depth) => {
        const isOpen = expanded[node.path] === true
        const groupActive = selected !== null && selected.path === node.path
        const children = Array.isArray(node.children) ? node.children : []
        return h(
          'div',
          { key: node.path, className: 'vp-tree-dir' },
          h(
            'div',
            {
              className: 'vp-group-row',
              'data-active': groupActive,
              'data-group': node.name,
              'data-open': isOpen ? 'true' : 'false',
              role: 'button',
              tabIndex: 0,
              title: node.path,
              onClick: () => {
                /* 收起分组时把子文件夹一起收掉；展开时只开自己这一层（2026-11-26 大王要求） */
                if (isOpen) {
                  setExpanded((prev) => ({ ...prev, ...collapseUnder(node) }))
                } else {
                  setExpanded((prev) => ({ ...prev, [node.path]: true }))
                }
                setSelected(node)
                setConfirmDelete(false)
                setRenaming(false)
                setMoveOpen(false)
                setCtxMenu(null)
              },
              onContextMenu: (event) => openCtxMenu(event, node),
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  /* 键盘操作也走同一套「收起连子目录一起收」的逻辑 */
                  if (isOpen) {
                    setExpanded((prev) => ({ ...prev, ...collapseUnder(node) }))
                  } else {
                    setExpanded((prev) => ({ ...prev, [node.path]: true }))
                  }
                }
              },
            },
            h('span', { className: 'vp-tree-caret' }, isOpen ? '▾' : '▸'),
            h('span', { className: 'vp-group-ic' }, h(BoardIcon, { name: MATERIAL_ICON_OF(node.name), className: 'wb-ic' })),
            h('span', { className: 'vp-group-t' }, node.name),
            h('span', { className: 'vp-group-n' }, String(children.length)),
            h(
              'button',
              {
                type: 'button',
                className: 'vp-group-add',
                title: t('vaultNew'),
                'aria-label': t('vaultNew'),
                'data-open': createMenu !== null && createMenu.path === node.path ? 'true' : 'false',
                onClick: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  /* 再点一次同一个 ＋ 就收起（2026-11-26） */
                  if (createMenu !== null && createMenu.path === node.path) { setCreateMenu(null); return }
                  const pos = dropPositionOf(event.currentTarget, DROP_W)
                  if (pos === null) return
                  setCreateMenu({ path: node.path, left: pos.left, top: pos.top })
                },
              },
              '＋',
            ),
          ),
          isOpen
            ? [
              /* 命名框排在最前（2026-11-24）：新东西总是排在目录最上面，一眼看得见 */
              createPending !== null && createPending.dir === node.path ? createRow(depth + 1) : null,
              children.length === 0
                ? h('div', { className: 'vp-tree-empty', style: { paddingLeft: `${30 + depth * 14}px` } }, t('vaultEmptyDir'))
                : children.map((child) => treeNode(child, depth + 1)),
            ]
            : null,
        )
      }

      const treeNode = (node, depth) => {
        if (node.type === 'dir') {
          /* 五个固定分类走独立渲染（折叠 + 计数 + ＋），其余目录还是老样子 */
          if (isMaterialGroupPath(node.path)) return materialGroupNode(node, depth)
          const isOpen = expanded[node.path] === true
          const dirActive = selected !== null && selected.path === node.path
          /* 三个固定库：图标换成库别、样式加粗、不可删（见下方工具栏的禁用逻辑） */
          const fixedLib = isFixedLib(node.path)
          /* 库级图标分开（Lucide）：素材=archive 文案=pen 写作=bookOpen；普通目录=folder */
          const libIconName = node.path === '素材' ? 'archive'
            : node.path === '文案' ? 'pen'
            : node.path === '写作' ? 'bookOpen'
            : 'folder'
          const canDragDir = !fixedLib && !isMaterialGroupPath(node.path)
          const isDraggingDir = dragFolder !== null && dragFolder.path === node.path
          const dropPos = dropHint !== null && dropHint.path === node.path ? dropHint.pos : undefined
          const renamingDirThis = renaming && renameTargetRef.current !== null && renameTargetRef.current.path === node.path
          return h(
            'div',
            { key: node.path, className: 'vp-tree-dir' },
            renamingDirThis
              ? h(
                'div',
                { className: 'vp-tree-row vp-tree-row-edit', style: { paddingLeft: `${6 + depth * 14}px` } },
                h('span', { className: 'vp-tree-caret' }, isOpen ? '▾' : '▸'),
                h('span', { className: fixedLib ? 'vp-tree-icon vp-tree-icon-lib' : 'vp-tree-icon vp-tree-icon-dir' }, h(BoardIcon, { name: libIconName, className: 'wb-ic' })),
                h('input', {
                  className: 'vp-tree-input',
                  autoFocus: true,
                  value: renameDraft,
                  onClick: (event) => event.stopPropagation(),
                  onChange: (event) => setRenameDraft(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') { event.preventDefault(); void commitRename() }
                    else if (event.key === 'Escape') { event.preventDefault(); cancelRename() }
                  },
                  onBlur: () => { if (!renameGuard.current.cancelled) void commitRename() },
                }),
              )
              : h(
              'button',
              {
                type: 'button',
                className: 'vp-tree-row',
                'data-active': dirActive,
                'data-kind': 'dir',
                'data-dragging': isDraggingDir ? 'true' : undefined,
                'data-drop': dropPos,
                draggable: canDragDir,
                onDragStart: canDragDir ? (event) => {
                  event.stopPropagation()
                  const parent = parentDirOf(node.path)
                  setDragFolder({ path: node.path, parent })
                  setDropHint(null)
                  if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', node.path) }
                } : undefined,
                onDragOver: canDragDir ? (event) => {
                  if (dragFolder === null || dragFolder.path === node.path) return
                  if (dragFolder.parent !== parentDirOf(node.path)) return
                  event.preventDefault()
                  event.stopPropagation()
                  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
                  const rect = event.currentTarget.getBoundingClientRect()
                  const pos = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                  setDropHint((prev) => (prev && prev.path === node.path && prev.pos === pos ? prev : { path: node.path, pos }))
                } : undefined,
                onDragLeave: canDragDir ? () => {
                  setDropHint((prev) => (prev && prev.path === node.path ? null : prev))
                } : undefined,
                onDrop: canDragDir ? (event) => {
                  if (dragFolder === null || dragFolder.path === node.path) return
                  if (dragFolder.parent !== parentDirOf(node.path)) return
                  event.preventDefault()
                  event.stopPropagation()
                  const rect = event.currentTarget.getBoundingClientRect()
                  const pos = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                  const fromPath = dragFolder.path
                  setDragFolder(null)
                  setDropHint(null)
                  void reorderVaultFolder(fromPath, node.path, pos)
                } : undefined,
                onDragEnd: canDragDir ? () => { setDragFolder(null); setDropHint(null) } : undefined,
                style: { paddingLeft: `${6 + depth * 14}px` },
                onClick: () => {
                  // 点文件夹：既展开/收起，也设为当前选中（删除、重命名、新建子项用它定位）
                  setExpanded((prev) => ({ ...prev, [node.path]: !prev[node.path] }))
                  setSelected(node)
                  setConfirmDelete(false)
                  setRenaming(false)
                  setMoveOpen(false)
                  setCtxMenu(null)
                },
                /* 右键菜单：重命名 / 移动到… / 删除 */
                onContextMenu: (event) => openCtxMenu(event, node),
                title: node.path,
              },
              /* 缩进参考线（2026-11-26 大王要求）：深一层画一根竖线，绝对定位不吃 flex 布局 */
              depth > 0 ? h('span', { className: 'vp-guides', style: { left: '12px', width: (depth * 14) + 'px' } }, Array.from({ length: depth }, (ignored, guideIndex) => h('i', { key: guideIndex, className: 'vp-guide' }))) : null,
              h('span', { className: 'vp-tree-caret' }, isOpen ? '▾' : '▸'),
              /* 库节点用库别图标，一眼能分清是素材库还是文案库/写作库 */
              h('span', { className: fixedLib ? 'vp-tree-icon vp-tree-icon-lib' : 'vp-tree-icon vp-tree-icon-dir' }, h(BoardIcon, { name: libIconName, className: 'wb-ic' })),
              h('span', { className: 'vp-tree-name' }, node.name),
            ),
            confirmDelete && selected !== null && selected.path === node.path
              ? h('div', {
                className: 'vp-inline-del',
                style: { paddingLeft: `${18 + depth * 14}px` },
                onClick: (e) => e.stopPropagation(),
              },
                h('span', { className: 'vp-inline-del-t' }, `${t('vaultDelete')}「${node.name}」（${t('vaultDeleteDirWarn')}）？`),
                h('button', { type: 'button', className: 'vp-inline-del-go', onClick: () => void deleteSelected() }, t('vaultConfirmDelete')),
                h('button', { type: 'button', className: 'vp-inline-del-x', onClick: () => setConfirmDelete(false) }, t('cancel')),
              )
              : null,
            isOpen
              ? [
                createPending !== null && createPending.dir === node.path ? createRow(depth + 1) : null,
                node.children.length === 0
                  ? h('div', { className: 'vp-tree-empty', style: { paddingLeft: `${30 + depth * 14}px` } }, fixedLib ? t('vaultLibEmpty') : t('vaultEmptyDir'))
                  : node.children.map((child) => treeNode(child, depth + 1)),
              ]
              : null,
          )
        }
        const active = (selected !== null && selected.path === node.path) || (openedFile !== null && openedFile.path === node.path)
        const isMarkdown = /\.(md|markdown)$/i.test(node.name)
        const renamingFileInTree = renaming && renameTargetRef.current !== null && renameTargetRef.current.path === node.path && (!openedFile || openedFile.path !== node.path)
        if (renamingFileInTree) {
          return h(
            'div',
            { key: node.path, className: 'vp-tree-row vp-tree-row-edit', style: { paddingLeft: `${22 + depth * 14}px` } },
            h('span', { className: 'vp-tree-icon' }, h(BoardIcon, { name: node.image ? 'image' : isMarkdown ? 'fileText' : isPlayablePath(node.path) ? (isAudioPath(node.path) ? 'music' : 'video') : 'file', className: 'wb-ic' })),
            h('input', {
              className: 'vp-tree-input',
              autoFocus: true,
              value: renameDraft,
              onClick: (event) => event.stopPropagation(),
              onChange: (event) => setRenameDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); void commitRename() }
                else if (event.key === 'Escape') { event.preventDefault(); cancelRename() }
              },
              onBlur: () => { if (!renameGuard.current.cancelled) void commitRename() },
            }),
          )
        }
        const fileRowEl = h(
          'button',
          {
            type: 'button',
            className: 'vp-tree-row',
            'data-active': active,
            'data-kind': 'file',
            style: { paddingLeft: `${22 + depth * 14}px` },
            onClick: () => { setCtxMenu(null); openFile(node) },
            /* 右键菜单：重命名 / 移动到… / 删除 */
            onContextMenu: (event) => openCtxMenu(event, node),
            title: node.path,
          },
          /* 缩进参考线：文件行也要画，否则文件夹里的文件看不出属于哪一层（2026-11-26） */
          depth > 0 ? h('span', { className: 'vp-guides', style: { left: '12px', width: (depth * 14) + 'px' } }, Array.from({ length: depth }, (ignored, guideIndex) => h('i', { key: guideIndex, className: 'vp-guide' }))) : null,
          h('span', { className: 'vp-tree-icon' }, h(BoardIcon, { name: node.image ? 'image' : isMarkdown ? 'fileText' : isPlayablePath(node.path) ? (isAudioPath(node.path) ? 'music' : 'video') : 'file', className: 'wb-ic' })),
          h('span', { className: 'vp-tree-name' }, node.name),
        )
        const showFileDel = confirmDelete && selected !== null && selected.path === node.path
        if (!showFileDel) return fileRowEl
        return h(Fragment, { key: node.path },
          fileRowEl,
          h('div', {
            className: 'vp-inline-del',
            style: { paddingLeft: `${18 + depth * 14}px` },
            onClick: (e) => e.stopPropagation(),
          },
            h('span', { className: 'vp-inline-del-t' }, `${t('vaultDelete')}「${node.name}」？`),
            h('button', { type: 'button', className: 'vp-inline-del-go', onClick: () => void deleteSelected() }, t('vaultConfirmDelete')),
            h('button', { type: 'button', className: 'vp-inline-del-x', onClick: () => setConfirmDelete(false) }, t('cancel')),
          ),
        )
      }

      if (root === undefined) {
        const loadingBody = h('div', { className: 'vp-pad vp-hint' }, t('loading'))
        return embedded ? loadingBody : h('div', { className: 'dn-root' }, loadingBody)
      }

      if (root === null) {
        const pickBody = h(
            'div',
            { className: 'vp-pick' },
            h('h2', null, t('vaultPickTitle')),
            h('p', { className: 'vp-hint' }, t('vaultPickHint')),
            h('input', {
              className: 'vp-pick-input',
              value: rootDraft,
              placeholder: t('vaultPickPlaceholder'),
              onChange: (event) => setRootDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') void pickRoot()
              },
            }),
            rootError !== '' ? h('div', { className: 'vp-error' }, rootError) : null,
            h('button', { type: 'button', className: 'dn-btn dn-btn-primary', onClick: () => void pickRoot() }, t('vaultPickConfirm')),
          )
        return embedded ? pickBody : h('div', { className: 'dn-root' }, pickBody)
      }

      const isImage = openedFile !== null && openedFile.image === true
      /* 视频 / 音频：中栏画播放卡片，不在页面里播（2026-11-24 大王要求） */
      const isPlayable = openedFile !== null && openedFile.type !== 'dir' && isPlayablePath(openedFile.path)
      // 电子书（mobi/azw3）是二进制只读格式：能看、能划线，但不能编辑写回。
      const isReadOnlyDoc = doc !== null && doc.readOnly === true
      const canEdit = openedFile !== null && !isImage && doc !== null && !isReadOnlyDoc

      /**
       * 阅读设置四件套：字号 / 字体 / 行距 / 底色。
       *
       * ⚠️ 这里不再出现任何 <select>：原生下拉在 DSH 这种自绘界面里太突兀，
       *    文案台那边一个原生控件都没有。三个下拉全部换成自绘小面板（.vpb-menu）。
       *    展开状态统一由 VaultPage 的 openMenu 管（同一时刻只开一个）。
       *    注意：本函数是渲染期调用的普通函数、不是组件，里面不许出现任何 hook。
       */
      /* icon：按钮最左边画一个小图标（字体下拉用它，见 renderDrop('font', …) 处注释）。
       * 传空串或不传就不画，字号 / 行距 / 底色三个下拉不受影响。 */
      const renderDrop = (key, label, title, items, current, onPick, icon, align) =>
        h(
          'div',
          { className: 'vpb-drop', key, 'data-align': align === 'right' ? 'right' : undefined },
          h(
            'button',
            {
              type: 'button',
              className: 'vpb-pill vpb-dropbtn',
              'data-open': openMenu === key ? 'true' : 'false',
              title,
              'aria-haspopup': 'listbox',
              'aria-expanded': openMenu === key ? 'true' : 'false',
              onClick: () => setOpenMenu((open) => (open === key ? '' : key)),
              // label 可能为空（字体下拉在「跟随主题」时就是空的），
              // 空文本按钮必须靠 aria-label 才读得出来，所以两边都写上 title。
              'aria-label': title,
            },
            // 底色下拉的触发器换成「半黑半白的圆」（2026-11-26 大王要的截图样式）：
            // 一颗对比度圆点比「背景 ▾」这种文字按钮更直白，菜单项仍是原来那五个底色。
            key === 'bg'
              ? h('span', { className: 'vpb-contrast', 'aria-hidden': 'true' })
              : h(
                Fragment,
                null,
                icon === undefined || icon === '' ? null : h(BoardIcon, { name: icon, className: 'wb-ic-xs' }),
                h('span', { className: 'vpb-droplabel' }, label),
                h('span', { className: 'vpb-caret' }, '▾'),
              ),
          ),
          openMenu === key
            ? h(
              'div',
              { className: 'vpb-menu', role: 'listbox' },
              items.map((item) => h(
                'button',
                {
                  key: item.id === '' ? '__auto__' : item.id,
                  type: 'button',
                  className: 'vpb-menu-item',
                  role: 'option',
                  'data-on': item.id === current ? 'true' : 'false',
                  'aria-selected': item.id === current ? 'true' : 'false',
                  onClick: () => { setOpenMenu(''); onPick(item.id) },
                },
                h('span', { className: 'vpb-menu-t' }, item.label),
                h('span', { className: 'vpb-menu-check' }, item.id === current ? h(BoardIcon, { name: 'check', className: 'wb-ic-xs' }) : ''),
              )),
            )
            : null,
        )

      const renderReaderControls = () => {
        const fontItems = READER_FONTS.map((item) => ({ id: item.id, label: t(item.labelKey) }))
        const lineItems = ['1.5', '1.75', '1.85', '2', '2.2'].map((value) => ({ id: value, label: value }))
        const bgItems = READER_BACKGROUNDS.map((item) => ({ id: item.id, label: t(item.labelKey) }))
        const labelOf = (items, id) => {
          const hit = items.find((item) => item.id === id)
          return hit === undefined ? String(id) : hit.label
        }
        const lineValue = String(readerLine)
        /* 字号：12~28 每档一项（大王的手机屏也是逐档点比滑块准），当前值打勾 */
        const sizeItems = []
        for (let px = RF_SIZE_MIN; px <= RF_SIZE_MAX; px += 1) sizeItems.push({ id: String(px), label: px + 'px' })
        return [
          renderDrop('size', readerFontSize + 'px', t('readerZoom'), sizeItems, String(readerFontSize), (id) => {
            readerFontDirty.current = true
            setReaderFontSize(clampInt(Number(id), RF_SIZE_MIN, RF_SIZE_MAX, RF_SIZE_DEFAULT))
          }),
          /* 字体下拉（2026-11-18 大王反馈歧义）：
           * 原来按钮上写「主题默认」，和右边底色那个「跟随主题」并排，两个都像在换主题。
           * 现在「跟随主题」时按钮只留图标（Lucide type 的 A 字形）+ ▾，选过具体字体才显示字体名。 */
          renderDrop('font', readerFont === '' ? '' : labelOf(fontItems, readerFont), t('readerFont'), fontItems, readerFont, (id) => {
            readerFontDirty.current = true
            setReaderFont(readerFontOf(id))
          }, 'font'),
          renderDrop('line', t('readerLine'), t('readerLine'), lineItems, lineValue, (id) => {
            readerFontDirty.current = true
            setReaderLine(readerLineOf(id))
          }),
          renderDrop('bg', t('readerBg'), t('readerBg'), bgItems, readerBg, (id) => {
            readerDirty.current = true
            setReaderBg(readerBgOf(id))
          }),
        ]
      }

      // 文档工具条：素材库改成三栏后，它从文档列里提出来挂在标题下面。
      // 观感对齐文案台 .cb-toolbar：整条一个圆角描边容器，组与组之间竖分隔条。
      // 分组顺序：文件信息 ‖ 阅读设置（字号 + 字体 + 行距 + 底色）‖ 标注 ‖ 保存状态 + 保存 + 删除。
      const docBar = h(
        'div',
        {
          className: 'vpb-bar',
          // 有下拉展开时把 overflow 放开，否则绝对定位的面板会被横向滚动容器裁掉
          'data-menu': openMenu === '' ? 'false' : 'true',
        },
        /* 左组：阅读排版四件套；右组：查找 / 复制 / 历史版本（2026-11-27 2B 极简底线分栏） */
        h('div', { className: 'vpb-grp' }, renderReaderControls()),
        h('span', { className: 'vpb-spacer' }),
        saveState === 'saving'
          ? h('span', { className: 'vpb-state', 'data-state': 'saving' }, t('vaultSaving'))
          : saveState === 'error'
            ? h('span', { className: 'vpb-state', 'data-state': 'error' }, t('vaultSaveFailed'))
            : null,
        h(
          'div',
          { className: 'vpb-grp' },
          h(
            'button',
            {
              type: 'button',
              className: 'vpb-pill vpb-ib vpb-ib-icon',
              disabled: !doc,
              'data-active': allFolded ? 'true' : 'false',
              title: allFolded ? t('readerUnfoldAll') : t('readerFoldAll'),
              'aria-label': allFolded ? t('readerUnfoldAll') : t('readerFoldAll'),
              onClick: (event) => {
                const next = !allFolded
                toggleAllHeadings(event.currentTarget.closest('.vp-doc'), next)
                setAllFolded(next)
              },
            },
            h(BoardIcon, { name: allFolded ? 'chevronsUpDown' : 'chevronsDownUp', className: 'wb-ic' }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'vpb-pill vpb-ib vpb-ib-icon',
              disabled: !doc,
              title: t('docFind'),
              'aria-label': t('docFind'),
              onClick: () => {
                /* 浏览器原生查找（与文案区/写作区同一套）*/
                if (typeof window.find === 'function') window.find('', false, false, true, false, false, false)
              },
            },
            h(BoardIcon, { name: 'search', className: 'wb-ic' }),
          ),
          mode === 'edit' && doc && doc.readOnly !== true
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'vpb-pill vpb-ib vpb-ib-icon',
                  title: '插入图片（默认打开素材/图片）',
                  'aria-label': '插入图片',
                  onMouseDown: (event) => event.preventDefault(),
                  onClick: () => {
                    const sel = editorRef.current ? readSelectionIn(editorRef.current) : null
                    void pickImageFromVault((rel, name) => {
                      const alt = String(name || 'image').replace(/\.[^.]+$/, '')
                      const snippet = `![${alt}](${rel})`
                      setDraft((prev) => insertImageSnippet(prev, snippet, sel))
                      setDoc((prev) => (prev ? { ...prev, dirty: true } : prev))
                      if (typeof props.onVaultMutated === 'function') props.onVaultMutated()
                    }, (err) => setError(messageOf(err)))
                  },
                },
                h(BoardIcon, { name: 'image', className: 'wb-ic' }),
              )
            : null,
          mode === 'edit' && doc && doc.readOnly !== true
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'vpb-pill vpb-ib vpb-ib-icon',
                  title: '自动排版（段首加两空格）',
                  'aria-label': '自动排版',
                  onClick: () => {
                    setDraft((prev) => autoFormatMarkdown(prev))
                    setDoc((prev) => (prev ? { ...prev, dirty: true } : prev))
                  },
                },
                h(BoardIcon, { name: 'sparkles', className: 'wb-ic' }),
              )
            : null,
                    h(
            'button',
            {
              type: 'button',
              className: 'vpb-pill vpb-ib vpb-ib-icon',
              disabled: !doc,
              title: t('vaultCopyAll'),
              'aria-label': t('vaultCopyAll'),
              onClick: () => void copyDoc(),
            },
            h(BoardIcon, { name: 'copy', className: 'wb-ic' }),
          ),
          doc
            ? renderDrop(
                'history',
                '',
                t('vaultHistory'),
                historyError !== ''
                  ? [{ id: '__err__', label: historyError }]
                  : history.length === 0
                    ? [{ id: '__empty__', label: t('vaultHistoryEmpty') }]
                    : history.map((item) => ({
                        id: item.name,
                        label:
                          String(item.stamp).replace('T', ' ').slice(5, 16) +
                          ' · ' +
                          Math.max(1, Math.round((item.size || 0) / 1024)) +
                          ' KB',
                      })),
                '',
                (id) => {
                  if (id === '__empty__' || id === '__err__') return
                  void restoreSnapshot(id)
                },
                'history',
                'right',
              )
            : null,
        ),
      )

      const editorContent = (() => {
        /*
         * ── 空状态（v0.3 重做）──────────────────────────────────────────────
         * 原来只有一句「在左边选一个文件」，等于什么都没说：
         * 新用户不知道能做什么，老用户也看不到上次看到哪儿了。
         * 现在给四件事：主提示、快捷入口、最近打开、库根路径。
         */
        if (!openedFile) {
          let totalFiles = 0
          let totalDirs = 0
          const countMat = (nodes) => {
            if (!Array.isArray(nodes)) return
            for (const nd of nodes) {
              if (!nd) continue
              if (nd.kind === 'dir' || nd.type === 'dir' || Array.isArray(nd.children)) {
                totalDirs += 1
                countMat(nd.children)
              } else {
                totalFiles += 1
              }
            }
          }
          countMat(tree)
          const lastUpdated = recent.length > 0 && recent[0] && recent[0].at ? relTime(recent[0].at) : '暂无'
          return h(
            'div',
            { className: 'vp-empty vp-launchpad' },
            h(
              'div',
              { className: 'vp-empty-hd' },
              h(
                'div',
                { className: 'vp-empty-hd-l' },
                h('h2', { className: 'vp-empty-title' }, '素材区 · 整库资料台'),
                h('div', { className: 'vp-empty-sub' }, t('vaultEmptySub')),
              ),
              h(
                'div',
                { className: 'vp-empty-acts' },
                h(
                  'button',
                  { type: 'button', className: 'vp-lp-btn', onClick: () => askCreate('dir', `${MATERIAL_ROOT}/${MATERIAL_NOTE_GROUP}`) },
                  h(BoardIcon, { name: 'folder', className: 'wb-ic-sm' }),
                  h('span', null, t('vaultNewDir')),
                ),
                h(
                  'button',
                  { type: 'button', className: 'vp-lp-btn is-primary', onClick: () => askCreate('file') },
                  h(BoardIcon, { name: 'plus', className: 'wb-ic-sm' }),
                  h('span', null, t('vaultNewFile')),
                ),
              ),
            ),
            h(
              'div',
              { className: 'vp-stats-sec' },
              h('div', { className: 'vp-sec-label' }, '素材库概览'),
              h(
                'div',
                { className: 'vp-stats-grid' },
                h(
                  'div',
                  { className: 'vp-stat-card' },
                  h('div', { className: 'vp-stat-k' }, '总素材数'),
                  h('div', { className: 'vp-stat-v' }, String(totalFiles)),
                  h('div', { className: 'vp-stat-d' }, '文档、图片与多媒体素材'),
                ),
                h(
                  'div',
                  { className: 'vp-stat-card' },
                  h('div', { className: 'vp-stat-k' }, '分类目录'),
                  h('div', { className: 'vp-stat-v' }, String(totalDirs)),
                  h('div', { className: 'vp-stat-d' }, '固定分类与自定义分组'),
                ),
                h(
                  'div',
                  { className: 'vp-stat-card' },
                  h('div', { className: 'vp-stat-k' }, '最近更新'),
                  h('div', { className: 'vp-stat-v is-sm' }, lastUpdated),
                  h('div', { className: 'vp-stat-d' }, recent.length > 0 && recent[0] ? recent[0].name : '从左侧选择或新建素材'),
                ),
              ),
            ),
            recent.length > 0
              ? h(
                'div',
                { className: 'vp-recent' },
                h(
                  'div',
                  { className: 'vp-recent-head' },
                  h('span', null, t('vaultRecent')),
                  h('span', { className: 'vp-recent-line' }),
                ),
                recent.map((item) => h(
                  'button',
                  {
                    key: item.path,
                    type: 'button',
                    className: 'vp-recent-item',
                    onClick: () => openRecent(item),
                    title: item.path,
                  },
                  h('span', { className: 'vp-recent-ic' }, h(BoardIcon, { name: 'fileText', className: 'wb-ic' })),
                  h('span', { className: 'vp-recent-name' }, item.name),
                  h('span', { className: 'vp-recent-path' }, dirOf(item.path)),
                  h('span', { className: 'vp-recent-time' }, relTime(item.at)),
                )),
              )
              : null,
          )
        }
        /* 2026-11-26 方案 6A：点固定分组/文件夹只做左栏展收与选中，不再把中栏清成空标题页 */
        if (isPlayable) {
          const sizeText = vaultSizeLabel(openedFile.size)
          const audio = isAudioPath(openedFile.path)
          return h(
            'div',
            { className: 'vp-media' },
            h(
              'div',
              { className: 'vp-media-ic' },
              h(BoardIcon, { name: audio ? 'music' : 'video', className: 'wb-ic-lg' }),
            ),
            h('div', { className: 'vp-media-name' }, openedFile.name),
            h(
              'div',
              { className: 'vp-media-meta' },
              audio ? t('vaultMediaAudio') : t('vaultMediaVideo'),
              sizeText === '' ? '' : ' · ' + sizeText,
            ),
            h('div', { className: 'vp-media-hint' }, t('vaultMediaHint')),
            h(
              'button',
              {
                type: 'button',
                className: 'vp-media-go',
                onClick: () => void openMediaExternally(openedFile),
              },
              h(BoardIcon, { name: audio ? 'music' : 'video', className: 'wb-ic-xs' }),
              h('span', null, t('vaultMediaOpen')),
            ),
          )
        }
        if (isImage) return h('div', { className: 'vp-imgwrap' }, h('img', { className: 'vp-img', src: buildImage(openedFile.path) }))
        if (!doc) return h('div', { className: 'vp-pad vp-hint' }, error !== '' ? error : t('vaultUnsupported'))
        const renamingDocTitle = renaming && renameTargetRef.current !== null && renameTargetRef.current.path === openedFile.path && renameTargetRef.current.type !== 'dir'
        return h(
          'div',
          { className: 'vp-doc' },
          h(
            'div',
            { className: 'vp-dochead' },
            renamingDocTitle
              ? h('input', {
                  className: 'vp-titleinput',
                  autoFocus: true,
                  value: renameDraft,
                  onChange: (event) => setRenameDraft(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void commitRename()
                    } else if (event.key === 'Escape') {
                      cancelRename()
                    }
                  },
                  onBlur: () => {
                    if (renameGuard.current.cancelled) return
                    void commitRename()
                  },
                })
              : mode === 'edit'
                ? h(
                    'button',
                    { type: 'button', className: 'vp-doctitle', onClick: () => startRename(openedFile) },
                    doc.title,
                  )
                : h('span', { className: 'vp-doctitle vp-doctitle-static' }, doc.title),
            renamingDocTitle
              ? h('span', { className: 'vp-ext' }, splitExt(openedFile.name, false).ext)
              : null,
            /* 改名入口同文件夹分支：阅读模式纯文本，编辑模式点标题原地改 */
            h('span', { className: 'dn-spacer' }),

            /* 复制路径按钮已删（2026-11-22）：入口挪进左栏右键菜单，文件夹也能复制 */
            /* 只读文件标一下（2026-11-23 大王要求）：普通文档恒为编辑态、不标；电子书这类只读的才标 */
            doc !== null && doc.readOnly === true ? h(ReadOnlyBadge, { t }) : null,
          ),
          docBar,
          // ── [全文搜索] 正文栏内的查找条：只在阅读模式显示，关闭即清理高亮
          /* 文档内查找条已删（2026-11-23 单模式化）：它只认阅读态 DOM。
             素材区的查找改成和文案区/写作区同一套（浏览器原生 window.find）。 */
          //    让阅读区与编辑区共享同一套底色/字体变量（队长裁定：不能只包 read 分支）。
          //    .vp-read 与编辑区的内部结构零改动。
          h(
            'div',
            {
              className: 'dn-reader',
              ref: readerRef,
              'data-rt-bg': readerBg,
              'data-rf-font': readerFont,
            },
            mode === 'read'
              ? h(
                Fragment,
                null,
                h(
                  'div',
                  { className: 'vp-read', onClick: onReadHeadingClick },
                  readNodes,
                ),
              )
              : h(
                Fragment,
                null,
                h(
                  'div',
                  {
                    // 不含 dn-reader：t7 的 .dn-reader 已包住整个三元，
                    // 再套一层会让 ::before 磨砂画两遍、isolation 叠两层（t7 提醒）。
                    // 变量靠外层继承，data-rt-* 也由外层提供，这里都不重复。
                    className: 'dn-edit',
                  },
                  h(MdEditorSurface, {
                    key: 'dn-edit-surface',
                    className: 'vp-editor-surface dn-edit-surface',
                    ariaLabel: t('modeEdit'),
                    editorRef,
                    echoRef: editorEcho,
                    draft,
                    mdPreview,
                    onAfterBlur: () => {
                      if (doc && doc.dirty) void saveDoc()
                    },
                  }),
                ),
                mdPreview.renderMenu(),
              ),
            ),
        )
      })()

      return h(
        embedded ? Fragment : 'div',
        embedded ? null : { className: 'dn-root' },
        embedded
          ? null
          : h(
              'header',
              { className: 'dn-header' },
              h('h1', { className: 'dn-title' }, t('panel')),
              h('span', { className: 'dn-spacer' }),
              doc && saveState === 'saving' ? h('span', { className: 'vp-savestate', 'data-state': 'saving' }, t('vaultSaving')) : null,
              doc && saveState === 'error' ? h('span', { className: 'vp-savestate', 'data-state': 'error' }, t('vaultSaveFailed')) : null,
            ),
        /*
         * ── 顶层栏（v0.3 改版）──────────────────────────────────────────────
         * 只放「整库级」的东西：品牌、面包屑、库级动作。
         *
         * 原来这里是两条：
         *   pathbar —— 库路径 + 回收站 + 打开文件夹 + 切换目录（文字按钮，占宽）
         *   toolbar —— 新建文件/新建夹/移动/上移/下移/字体/字号/行距/底色/
         *              大纲/标注/刷新/保存/删除 —— 十四个控件挤在一行
         * 后果：路径被挤到只剩几个字，且「改文件」和「调阅读」混在一起分不清。
         *
         * 现在按作用域拆三层：
         *   顶层栏     = 整库（换目录、打开、回收站、刷新）
         *   文档工具条 = 当前文件（模式、信息、阅读设置、标注、保存、删除）
         *   树面板     = 文件操作（新建、移动、排序、展开）
         */
        error !== '' ? h('div', { className: 'vp-error vp-error-bar' }, error) : null,
        message !== '' ? h('div', { className: 'vp-message' }, message) : null,


        moveOpen && selected
          ? h(
              Fragment,
              null,
              h('div', { className: 'vp-moveoverlay', onClick: () => setMoveOpen(false) }),
              h(
                'div',
                { className: 'vp-deletebar vp-movebar' },
                h('span', { className: 'vp-hint vp-movetitle' }, `${t('vaultMoveTo')}${selected.name}`),
              h(
                'div',
                { className: 'vp-movelist' },
                moveTargets.map((target) =>
                  h(
                    'button',
                    {
                      type: 'button',
                      key: target.path === '' ? '__root__' : target.path,
                      className: 'vp-movetarget',
                      'data-current': target.current === true,
                      style: { paddingLeft: `${8 + target.depth * 16}px` },
                      onClick: () => void doMove(target.path),
                      disabled: target.current === true,
                      title: target.path,
                    },
                    h('span', { className: 'vp-moveicon' }, h(BoardIcon, { name: target.path === '' ? 'house' : 'folder', className: 'wb-ic' })),
                    h('span', { className: 'vp-movename' }, target.path === MATERIAL_ROOT ? t('vaultMoveRoot') : target.name),
                    target.current === true ? h('span', { className: 'vp-movecurrent' }, t('vaultMoveHere')) : null,
                  ),
                ),
              ),
              h('button', { type: 'button', className: 'dn-btn', onClick: () => setMoveOpen(false) }, t('cancel')),
              ),
            )
          : null,
        h(
          'div',
          { className: 'vp-body' },
          h(
            'div',
            {
              className: treeHidden ? 'vp-tree vp-tree-fold' : 'vp-tree',
              style: vaultConsoleOpen ? { display: 'none' } : { width: `${treeHidden ? 30 : treeWidth}px` },
            },
            /* 收起态（2026-11-24 大王要求）：整条缩成 30px 窄栏，只留一个展开按钮。
               照抄文案区 .cb-list-fold 的做法，左右两侧观感一致。 */
            treeHidden
              ? h(
                Fragment,
                null,
                h('button', {
                  type: 'button',
                  className: 'cb-list-rail',
                  title: t('panelShow'),
                  'aria-label': t('panelShow'),
                  onClick: () => setTreeHidden(false),
                },
                  h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' }),
                  h('span', { className: 'cb-list-rail-t' }, t('vaultTreeTitle')),
                ),
              )
              : h(
                Fragment,
                null,
            /*
             * 这里原来有一条「库 / 工作台」标题行（.vp-libhead），标题下面还挂着库根路径。
             * 大王要的是「和其他工作台一样，直接就是搜索框」——
             * 文案台 (.cb-list) 和写作台 (.wbg-list) 左栏都是搜索框打头，
             * 所以这一栏整个删掉，搜索框直接成为左栏顶部。
             */
            /*
             * 搜索框：结构与文案台 .cb-search 一致（描边容器 + 🔍 图标 + 透明 input）。
             * 图标内联 SVG，因为 CbIcon 定义在文件后半段，素材库作用域里拿不到。
             */
            /* 搜索框 + 收起左栏按钮同一行（2026-11-24 大王要求：按钮挪到搜索栏右侧） */
            h('div', { className: 'vp-searchrow' },
              h('div', { className: 'vp-search' },
                h('svg', {
                  className: 'vp-search-ic',
                  viewBox: '0 0 24 24',
                  'aria-hidden': 'true',
                  focusable: 'false',
                },
                  h('path', { d: 'M10.5 3.5a7 7 0 1 0 .01 14.01A7 7 0 0 0 10.5 3.5Z' }),
                  h('path', { d: 'm20 20-4.2-4.2' }),
                ),
                h('input', {
                  className: 'vp-search-field',
                  type: 'text',
                  value: query,
                  placeholder: t('vaultSearch'),
                  onChange: (event) => {
                    setQuery(event.target.value)
                    scheduleSearch(event.target.value)
                  },
                }),
                query !== ''
                  ? h('button', {
                    type: 'button',
                    className: 'wb-search-clear',
                    title: t('searchClear'),
                    'aria-label': t('searchClear'),
                    onClick: () => { setQuery(''); scheduleSearch('') },
                  }, h(BoardIcon, { name: 'x', className: 'wb-ic-xs' }))
                  : null,
              ),
              h('button', {
                type: 'button',
                className: 'cb-fold',
                title: t('panelHide'),
                'aria-label': t('panelHide'),
                onClick: () => setTreeHidden((hidden) => !hidden),
              }, h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' })),
            ),

            /*
             * ── 文件操作条（v0.3 新增）──────────────────────────────────────
             * 从顶层 toolbar 搬下来的：新建 / 移动 / 上下移 / 展开。
             * 放在树面板里，因为它作用的对象就是这棵树。
             * 「新建」合并成一个下拉：新建文件 / 新建文件夹。
             */
            /*
             * .vp-treeops 整块已删（2026-11-18）：
             *   · 加号按钮挪到左栏底部浮动（大王要求「加号放下面」）
             *   · 移动到/上下移都进了右键菜单
             *   · 所以这条操作条已经没有任何内容，留着只撑空白
             */
            /*
             * 右键菜单：重命名 / 移动到… / 删除。
             *
             * 大王要求把「移动」「删除」从工具栏挪到右键，界面上不再留按钮。
             * 用 fixed 定位（视口坐标），因为树面板有 overflow，绝对定位会被裁。
             * mousedown 在 document 上会关掉它 —— 所以菜单项用 onMouseDown 阻止冒泡 + onClick 执行，
             * 否则点菜单项的那一刻就被自己的关闭监听吃掉了。
             */
            ctxMenu
              ? (() => {
                  /*
                   * 素材库五个固定分类：不可改名、不可删除、不可移动，
                   * 右键只留「复制路径」（2026-11-22 大王要求）。
                   */
                  const node = ctxMenu.node
                  const groupNode = isMaterialGroupPath(node.path)
                  return h(
                'div',
                {
                  className: 'vp-ctxmenu',
                  style: { left: ctxMenu.x + 'px', top: ctxMenu.y + 'px' },
                  onMouseDown: (event) => event.stopPropagation(),
                  onContextMenu: (event) => event.preventDefault(),
                },
                h('div', { className: 'vp-ctxmenu-h' }, node.name),
                groupNode
                  ? null
                  : h('button', {
                      type: 'button',
                      className: 'vp-ctxmenu-item',
                      disabled: isFixedLib(node.path),
                      onClick: () => {
                        setCtxMenu(null)
                        startRename(node)
                      },
                    }, t('vaultRename')),
                groupNode
                  ? null
                  : h('button', {
                      type: 'button',
                      className: 'vp-ctxmenu-item',
                      onClick: () => {
                        setCtxMenu(null)
                        openMovePicker(node)
                      },
                    }, t('vaultMoveTo')),
                /* 复制绝对路径（2026-11-22）：文件夹与文件都支持，固定分类也支持 */
                h('button', {
                  type: 'button',
                  className: 'vp-ctxmenu-item',
                  onClick: () => {
                    setCtxMenu(null)
                    void copyNodePath(node)
                  },
                }, t('vaultCopyPath')),
                h('button', {
                  type: 'button',
                  className: 'vp-ctxmenu-item',
                  onClick: () => {
                    setCtxMenu(null)
                    void copyNodeFile(node)
                  },
                }, t('vaultCopyFile')),
                /* 打开文件夹（2026-11-24 大王要求：从顶栏挪进右键菜单） */
                h('button', {
                  type: 'button',
                  className: 'vp-ctxmenu-item',
                  onClick: () => {
                    setCtxMenu(null)
                    void openFolderAt(node.path)
                  },
                }, t('vaultOpenFolder')),
                groupNode
                  ? null
                  : h('i', { className: 'vp-ctxmenu-sep' }),
                groupNode
                  ? null
                  : h('button', {
                      type: 'button',
                      className: 'vp-ctxmenu-item vp-ctxmenu-danger',
                      disabled: isFixedLib(node.path),
                      onClick: () => {
                        setCtxMenu(null)
                        setConfirmDelete(true)
                      },
                    }, t('vaultDelete')),
                  )
                })()
              : null,

            h(
              'div',
              { className: 'vp-treehead' },
              h('span', { className: 'vp-treehead-title' }, searching ? t('vaultSearch') : t('vaultTreeTitle')),
            /*
             * 顶部那个 ＋ 已删除（2026-11-26 大王要求：只保留五个固定分组行上的 ＋，
             * 否则「新建文件」的落点会因为「当前有没有选中」而变得猜不透）。
             */
              h(
                'button',
                {
                  type: 'button',
                  className: 'vp-treehead-btn',
                  onClick: allExpanded ? collapseAll : expandAll,
                  title: allExpanded ? t('vaultCollapseAll') : t('vaultExpandAll'),
                },
                allExpanded ? t('vaultCollapseAll') : t('vaultExpandAll'),
              ),
              /*
               * 排序切换。原来这里只有一个「重置为名称排序」——只能回退，不能选。
               * 现在点开是三种方式 + 一条「清除手动排序」，两件事分开：
               *   · 三种方式决定「没手排过的条目」怎么排（存设置，下次还生效）
               *   · 清除手动排序只清 order.json，不动当前排序方式
               */
              h(
                'div',
                { className: 'vp-sortwrap' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'vp-treehead-btn vp-sortbtn',
                    'data-open': sortOpen ? 'true' : 'false',
                    title: t('vaultSortTitle'),
                    'aria-haspopup': 'true',
                    'aria-expanded': sortOpen ? 'true' : 'false',
                    onClick: () => setSortOpen((open) => !open),
                  },
                  h('span', { className: 'vp-sortbtn-txt' }, t('vaultSort')),
                  h('span', { className: 'vp-sortbtn-caret' }, '▾'),
                ),
                sortOpen
                  ? h(
                    'div',
                    { className: 'vp-sortdrop' },
                    SORT_OPTIONS.map((item) =>
                      h(
                        'button',
                        {
                          key: item.id,
                          type: 'button',
                          className: 'vp-sortdrop-item',
                          'data-active': sortBy === item.id,
                          onClick: () => void changeSort(item.id),
                        },
                        h('span', { className: 'vp-sortdrop-t' }, t(item.labelKey)),
                        sortBy === item.id ? h('span', { className: 'vp-sortdrop-ok' }, h(BoardIcon, { name: 'check', className: 'wb-ic-xs' })) : null,
                      ),
                    ),
                    h('div', { className: 'vp-sortdrop-sep' }),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'vp-sortdrop-item vp-sortdrop-clear',
                        onClick: () => { setSortOpen(false); void resetOrder() },
                      },
                      h('span', { className: 'vp-sortdrop-t' }, t('vaultSortClear')),
                    ),
                  )
                  : null,
              ),
            ),
            h(
              'div',
              { className: 'vp-treelist', onClick: (event) => { if (event.target === event.currentTarget) clearVaultPick() } },
              searching
                ? h(
                    'div',
                    { className: 'vp-resultlist' },
                    searchError !== '' ? h('div', { className: 'vp-error vp-pad' }, searchError) : null,
                    results.length === 0
                      ? h('div', { className: 'vp-tree-empty vp-pad' }, t('vaultSearchEmpty'))
                      : results.map((item) =>
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'vp-resultrow',
                              key: item.path,
                              onClick: () => {
                                const parts = String(item.path || '').split('/')
                                if (parts.length > 1) {
                                  setExpanded((prev) => {
                                    const next = { ...(prev || {}) }
                                    for (let k = 1; k < parts.length; k += 1) next[parts.slice(0, k).join('/')] = true
                                    return next
                                  })
                                }
                                setQuery('')
                                scheduleSearch('')
                                void openFile({ path: item.path, name: item.name, type: 'file', image: false })
                              },
                              title: item.path,
                            },
                            h('span', { className: 'vp-resultname' }, item.name),
                            item.excerpt !== ''
                              ? h('span', { className: 'vp-resultexcerpt' }, item.excerpt)
                              : null,
                          ),
                        ),
                  )
                : flatTree.length === 0
                  ? h('div', { className: 'vp-tree-empty vp-pad' }, t('vaultEmptyDir'))
                  : flatTree.map((node) => treeNode(node, 0)),
            ),
            /*
             * 分组 ＋ 的下拉（2026-11-26 大王要求）：fixed 浮层，坐标按 ＋ 的 rect 算。
             * 两项都按「当前选中」定落点：选中文件夹 → 建在它里面；
             * 选中文件 → 建在它所在目录；什么都没选 → 建在这个分组根目录。
             */
            createMenu !== null
              ? h(
                'div',
                {
                  className: 'vp-newdrop',
                  style: { left: `${createMenu.left}px`, top: `${createMenu.top}px`, width: `${DROP_W}px` },
                  onMouseDown: (event) => event.stopPropagation(),
                },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'vp-newdrop-item',
                    onClick: () => {
                      const target = createDirInGroup(createMenu.path)
                      setCreateMenu(null)
                      askCreate('file', target)
                    },
                  },
                  h('span', { className: 'vp-newdrop-ic' }, h(BoardIcon, { name: 'fileText', className: 'wb-ic' })),
                  h('span', { className: 'vp-newdrop-t' }, t('vaultNewFile')),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'vp-newdrop-item',
                    onClick: () => {
                      const target = createDirInGroup(createMenu.path)
                      setCreateMenu(null)
                      askCreate('dir', target)
                    },
                  },
                  h('span', { className: 'vp-newdrop-ic' }, h(BoardIcon, { name: 'folder', className: 'wb-ic' })),
                  h('span', { className: 'vp-newdrop-t' }, t('vaultNewDir')),
                ),
              )
              : null,
              ),
          ),

          /* 左栏收起时不渲染分隔线（没有可拖的东西了） */
          (vaultConsoleOpen || treeHidden) ? null : h('div', {
            className: 'vp-splitter',
            title: '拖动调整宽度',
            onMouseDown: (event) => {
              event.preventDefault()
              const startX = event.clientX
              const startWidth = treeWidth
              const onMove = (moveEvent) => {
                const next = Math.min(620, Math.max(160, startWidth + (moveEvent.clientX - startX)))
                setTreeWidth(next)
              }
              const onUp = () => {
                document.removeEventListener('mousemove', onMove)
                document.removeEventListener('mouseup', onUp)
              }
              document.addEventListener('mousemove', onMove)
              document.addEventListener('mouseup', onUp)
            },
          }),
          vaultConsoleOpen
            ? h(BoardConsole, {
              boardKey: 'vault',
              boardTitle: '素材控制台',
              flowTitle: '素材流程',
              emptyFlowHint: '素材区不强套固定流程图，生图 / 整理笔记 / 浏览器搜集请直接使用助手输入框左下角的「专属工具」菜单。',
              backLabel: '切回素材库',
              showProjects: false,
              assistantStatus: vaultAssistStatus,
              subagentData: vaultSubagents,
              onRefreshSubagents: () => void refreshVaultSubagents(),
              onDispatch: dispatchVault,
              onBackToEditor: () => setVaultConsoleOpen(false),
              flash: (msg) => setMessage(msg),
              steps: [],
            })
            : null,
          h(
            'div',
            {
              className: 'dn-reader vp-doccol',
              hidden: vaultConsoleOpen,
              style: vaultConsoleOpen ? { display: 'none' } : undefined,
              /*
               * 2026-11-18：纸面上移到整个文档列（包住工具条 + 正文）。
               * 原来 .dn-reader 只包正文，工具条和标题行露出 bg-base，
               * 暗色下与正文纸面深浅不同 —— 和文案台同样的毛病。
               */
              'data-rt-bg': readerBg,
              'data-rf-font': readerFont,
              /*
               * 容器查询的宿主：CSS 里用 @container (min-width: 720px) 判断
               * 「这个文档列够不够宽」。够宽就平铺阅读设置，不够宽就收进 Aa。
               * 用容器查询而不是窗口媒体查询，是因为真正决定够不够的是
               * **文档列**的宽度（左树可拖、大纲可收），不是窗口宽度。
               */
              ref: doccolRef,
            },
          /*
           * ── 文档工具条 ──────────────────────────────────────────────────
           * 只放「当前这个文件」的操作。
           *
           * ⚠️ 宽度预算（2026-11-09 重构原因）：
           *   旧版把 字号(A-/值/A+)、字体、行距、底色 四个控件平铺，
           *   连同模式组/文件信息/标注/状态/保存/删除，8 个元素都是
           *   flex: 0 0 auto（不允许收缩），合计约 660px。
           *   窗口 <1100px 时放不下，右侧「保存/删除」被挤出容器并重叠。
           *
           *   现在：宽屏(≥720px)仍平铺；窄屏把四件套收进 .vp-aa 弹层，
           *   工具条固定部分降到约 360px，600px 窗口也装得下。
           */
            h('div', { className: 'vp-editor' }, editorContent),
            doc
              ? h(
                  'div',
                  { className: 'vp-docfoot' },
                  h('span', null, h('b', null, String(doc.text ? doc.text.length : 0)), ' ' + t('vaultFootWords')),
                  h('span', null, t('vaultFootPara') + ' ', h('b', null, String(doc.text ? doc.text.split(/\n\s*\n/).filter((part) => part.trim() !== '').length : 0))),
                  h('span', null, t('copyMinutesPrefix'), h('b', null, String(Math.max(1, Math.round((doc.text ? doc.text.length : 0) / 320)))), t('copyMinutesUnit')),
                  h('span', { className: 'dn-spacer' }),
                  saveState === 'saving'
                    ? h('span', { className: 'vp-savestate', 'data-state': 'saving' }, t('vaultSaving'))
                    : saveState === 'error'
                      ? h('span', { className: 'vp-savestate', 'data-state': 'error' }, t('vaultSaveFailed'))
                      : h('span', { className: 'vp-savestate', 'data-state': 'saved' }, t('vaultSaved')),
                )
              : null,
          ),
          /*
           * ── 大纲轨（v0.3 改造）────────────────────────────────────────────
           * 原来只有电子书才有章节面板，且塞在 vp-editor 内部。
           * 现在提升为**通用大纲**，任何文档都有：
           *   · 电子书 → 用 book.toc
           *   · Markdown → 扫描标题行（buildDocOutline）
           * 位置挪到最右侧独立一栏，可收起成窄条。
           */
          !embedded
            ? (outlineCollapsed
              ? null
              : h(Splitter, {
                className: 'vp-toc-split',
                width: tocW,
                applyWidth: setTocW,
                min: 200,
                max: 520,
                dir: 'left',
              }))
            : null,
          !embedded
            ? (outlineCollapsed
              ? h(
                'button',
                { type: 'button', className: 'vp-tocrail', onClick: () => setOutlineCollapsedByUser(false), title: t('tocPanel') },
                h('span', { className: 'vp-tocrail-txt' }, t('tocPanel')),
                h('span', { className: 'vp-tocrail-ic' }, '‹'),
              )
              : h(
                'div',
                { className: 'vp-toc', style: { width: tocW + 'px', flex: '0 0 ' + tocW + 'px' } },
                h(
                  'div',
                  { className: 'vp-toc-head' },
                  h('span', { className: 'vp-toc-title' }, t('tocPanel')),
                  outline.length > 0 ? h('span', { className: 'cb-outline-n' }, String(outline.length)) : null,
                  h('button', { type: 'button', className: 'vp-toc-collapse', onClick: () => setOutlineCollapsedByUser(true), title: t('tocCollapse') }, '›'),
                ),
                outline.length > 0
                  ? h(
                    'div',
                    { className: 'vp-toc-list' },
                    outline.map((node, index) => h(
                      'button',
                      {
                        key: node.id || ('toc-' + index),
                        type: 'button',
                        className: 'vp-toc-item',
                        'data-active': tocActive === node.id ? 'true' : 'false',
                        'data-level': String(node.level || 1),
                        style: { paddingLeft: (9 + ((node.level || 1) - 1) * 11) + 'px' },
                        onClick: () => jumpToOutline(node),
                        title: node.title,
                      },
                      node.title,
                    )),
                  )
                  : h('div', { className: 'vp-toc-empty' }, doc ? t('tocEmpty') : t('tocEmptyNoDoc')),
                outline.length > 0
                  ? h(
                    'div',
                    { className: 'vp-toc-foot' },
                    h('span', null, (activeIndex + 1) + ' / ' + outline.length),
                    h(
                      'div',
                      { className: 'vp-toc-progress' },
                      h('i', { style: { width: Math.round(((activeIndex + 1) / outline.length) * 100) + '%' } }),
                    ),
                  )
                  : null,
              ))
            : null,
          (embedded && !vaultConsoleOpen)
            ? h(Splitter, {
              className: 'cb-split',
              width: asideW,
              applyWidth: setAsideW,
              min: 200,
              max: 640,
              dir: 'left',
            })
            : null,
          embedded
            ? h(BoardAssistant, {
              t,
              ctx,
              root: typeof root === 'string' ? root : '',
              actionRef: vaultAssistRef,
              onStatusChange: setVaultAssistStatus,
              boardKey: 'vault',
              titleKey: 'vaultAssistant',
              placeholderKey: 'vaultAssistantInput',
              tasks: [],
              outline: (outlineCtx) => h(BoardOutline, {
                t,
                titleKey: 'tocPanel',
                emptyKey: doc === null ? 'tocEmptyNoDoc' : 'tocEmpty',
                items: outline.map((node) => ({ ...node, label: node.title })),
                activeId: tocActive,
                fold: outlineCtx.fold,
                folded: outlineCtx.folded,
                height: outlineCtx.height,
                onToggle: outlineCtx.onToggle,
                onPick: (item) => jumpToOutline(item),
              }),
              style: vaultConsoleOpen ? { display: 'none' } : { width: asideW + 'px' },
              getContext: () => {
                if (doc && openedFile) {
                  const text = typeof draft === 'string' && draft !== '' ? draft : (doc.text || '')
                  const ex = buildContextExcerpt(text, '', 0)
                  return {
                    docKind: '素材资料',
                    fileTitle: doc.title || vaultTitleOf(openedFile.path),
                    filePath: openedFile.path,
                    words: text.length,
                    ...ex,
                  }
                }
                const item = openedFile || selected
                if (item && typeof item.path === 'string') {
                  return {
                    docKind: item.type === 'dir' ? '素材目录' : '素材文件',
                    fileTitle: item.name || vaultTitleOf(item.path),
                    filePath: item.path,
                  }
                }
                return null
              },
              canApply: false,
              activeRef: openedFile
                ? { kind: '素材', label: openedFile.name || vaultTitleOf(openedFile.path), path: openedFile.path }
                : (selected ? { kind: '素材目录', label: selected.name, path: selected.path } : null),
            })
            : null,
        ),
      )
    }

    // ── 回收站板块（工作台第四板块，三个板块共用）────────────────────────
    //
    // 回收站不再寄生在素材库左栏：它读同一个库根（/dsh-notes/vault），
    // 但完全不依赖 VaultPage 的内部状态，所以素材库没打开也能用。
    //
    // .trash 里是平铺的「<时间戳>-<原名>」，按原名里带的目录分组显示；
    // 时间戳前缀还原成「2026-11-16 12:34」给人看。

      /** 时间戳前缀：2026-11-16T12-34-56-789Z-（Host 遇到重名还会插一段「-1-」序号）。 */
      const TB_STAMP_PREFIX = /^\d{4}-\d{2}-\d{2}T[\d-]+Z-(?:\d+-)?/
      /** 同一个前缀里抠出日期与时分，给条目行显示用。 */
      const TB_STAMP_PARTS = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})/

      /** 把 .trash 里的一个文件名拆成 { name, stamp, dir, file }。 */
      function trashEntryOf(item) {
        const raw = item && typeof item.name === 'string' ? item.name : ''
        const parts = TB_STAMP_PARTS.exec(raw)
        const stamp = parts ? parts[1] + '-' + parts[2] + '-' + parts[3] + ' ' + parts[4] + ':' + parts[5] : ''
        const rest = raw.replace(TB_STAMP_PREFIX, '')
        const cleaned = rest === '' ? raw : rest
        const slash = cleaned.lastIndexOf('/')
        return {
          name: raw,
          stamp,
          dir: slash >= 0 ? cleaned.slice(0, slash) : '',
          file: slash >= 0 ? cleaned.slice(slash + 1) : cleaned,
        }
      }

      /**
       * 按原目录分组：组名 = 原名里的目录部分；没有目录的归到「库根目录」一组。
       * 组内按文件名排序；库根目录永远排最前，其余按组名字面升序。
       */
      function groupTrash(items, rootLabel) {
        const buckets = new Map()
        for (const item of Array.isArray(items) ? items : []) {
          const entry = trashEntryOf(item)
          const key = entry.dir === '' ? rootLabel : entry.dir
          if (!buckets.has(key)) buckets.set(key, [])
          buckets.get(key).push(entry)
        }
        const groups = []
        buckets.forEach((list, key) => {
          list.sort((a, b) => a.file.localeCompare(b.file, 'zh'))
          groups.push({ key, label: key, entries: list })
        })
        groups.sort((a, b) => {
          if (a.key === rootLabel) return -1
          if (b.key === rootLabel) return 1
          return a.key.localeCompare(b.key, 'zh')
        })
        return groups
      }

      function TrashBoard(props) {
        const t = props.t
        const refreshTick = props.refreshTick === undefined ? 0 : props.refreshTick
        const [root, setRoot] = useState(typeof props.root === 'string' ? props.root : '')
        const [items, setItems] = useState([])
        const [error, setError] = useState('')
        /** 初值 true：挂载即拉列表，首帧不该先闪一下「回收站是空的」。 */
        const [loading, setLoading] = useState(true)
        const [confirmClear, setConfirmClear] = useState(false)
        /** 清空中：防连点，也用来把确认按钮换成「加载中…」 */
        const [clearing, setClearing] = useState(false)
        /** 挂载时先拉一次，之后只在 refreshTick 真的变了才重拉。 */
        const seenTick = useRef(null)

        const loadTrash = async () => {
          setLoading(true)
          setError('')
          try {
            const data = await vaultApiGet('/trash-list')
            setItems(Array.isArray(data.items) ? data.items : [])
          } catch (err) {
            setError(messageOf(err))
          } finally {
            setLoading(false)
          }
        }

        const restoreOne = async (name) => {
          setError('')
          try {
            await vaultApiPost('/trash-restore', { name })
            await loadTrash()
          } catch (err) {
            setError(messageOf(err))
          }
        }

        const clearAll = async () => {
          if (clearing) return
          setClearing(true)
          setError('')
          try {
            const res = await vaultApiPost('/trash-empty', {})
            setConfirmClear(false)
            await loadTrash()
            /* 部分条目被占用 / 权限不足时单项失败，Host 会回 failed 明细，这里如实提示 */
            if (res && Array.isArray(res.failed) && res.failed.length > 0) {
              const names = res.failed.slice(0, 3).map((x) => x.name).join('、')
              setError(`已清空 ${res.removed || 0} 项，另有 ${res.failed.length} 项因被占用或权限不足未能删除（${names}）`)
            }
          } catch (err) {
            setError(messageOf(err))
          } finally {
            setClearing(false)
          }
        }

        // 库根：与另外三个板块同一个值（素材库也走这条通道），这里自己读一份
        useEffect(() => {
          let alive = true
          vaultApiGet('/root')
            .then((data) => {
              if (alive && data && typeof data.root === 'string') setRoot(data.root)
            })
            .catch(() => {
              // 读不到库根不影响列表，路径位退化成 —
            })
          return () => {
            alive = false
          }
        }, [])

        // 顶栏 ⟳ 与板块内 ⟳ 共用这个计数：变了就重拉一次列表
        useEffect(() => {
          if (seenTick.current === refreshTick) return
          seenTick.current = refreshTick
          void loadTrash()
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [refreshTick])

        const groups = useMemo(
          () => groupTrash(items, t('trashRootGroup')),
          [items, t],
        )
        const total = items.length

        return h(
          'div',
          { className: 'tb-root' },
          h(
            'div',
            { className: 'tb-head' },
            h(
              'div',
              { className: 'tb-head-main' },
              h('span', { className: 'tb-title' }, t('tabTrash')),
              h('p', { className: 'tb-hint' }, t('trashHint')),
              h(
                'div',
                { className: 'tb-rootline' },
                h('span', { className: 'tb-root-k' }, t('trashRootLabel')),
                h('span', { className: 'tb-root-path', title: root || '' }, root || '—'),
              ),
            ),
            h(
              'div',
              { className: 'tb-actions' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'tb-btn',
                  title: t('vaultReload'),
                  'aria-label': t('vaultReload'),
                  onClick: () => void loadTrash(),
                },
                '⟳ ',
                t('vaultReload'),
              ),
              confirmClear
                ? h(
                  'span',
                  { className: 'tb-confirm' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'tb-btn tb-btn-danger',
                      disabled: clearing,
                      onClick: () => void clearAll(),
                    },
                    clearing ? t('loading') : t('trashClearConfirm'),
                  ),
                  h(
                    'button',
                    { type: 'button', className: 'tb-btn', onClick: () => setConfirmClear(false) },
                    t('cancel'),
                  ),
                )
                : h(
                  'button',
                  {
                    type: 'button',
                    className: 'tb-btn tb-btn-danger',
                    disabled: total === 0,
                    onClick: () => setConfirmClear(true),
                  },
                  t('vaultTrashClear'),
                ),
            ),
          ),
          error !== '' ? h('div', { className: 'tb-error' }, error) : null,
          h(
            'div',
            { className: 'tb-scroll' },
            total === 0 && loading ? h('div', { className: 'tb-empty' }, t('loading')) : null,
            total === 0 && !loading ? h('div', { className: 'tb-empty' }, t('vaultTrashEmpty')) : null,
            groups.map((group) =>
              h(
                'div',
                { className: 'tb-group', key: group.key },
                h(
                  'div',
                  { className: 'tb-group-h' },
                  h('span', { className: 'tb-group-t' }, group.label),
                  h('span', { className: 'tb-group-n' }, String(group.entries.length)),
                ),
                group.entries.map((entry) =>
                  h(
                    'div',
                    { className: 'tb-row', key: entry.name },
                    h(
                      'svg',
                      {
                        className: 'tb-row-ic',
                        viewBox: '0 0 24 24',
                        'aria-hidden': 'true',
                        focusable: false,
                      },
                      h('path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z' }),
                      h('path', { d: 'M14 3v5h5' }),
                    ),
                    h(
                      'div',
                      { className: 'tb-row-t' },
                      h('span', { className: 'tb-row-name', title: entry.name }, entry.file),
                      entry.stamp !== ''
                        ? h('span', { className: 'tb-row-time' }, t('trashDeletedAt') + ' ' + entry.stamp)
                        : null,
                    ),
                    h(
                      'button',
                      { type: 'button', className: 'tb-restore', onClick: () => void restoreOne(entry.name) },
                      t('vaultTrashRestore'),
                    ),
                  ),
                ),
              ),
            ),
          ),
        )
      }

    // ── 工作台页：四个板块（素材库 / 文案台 / 写作台 / 回收站）────────────
//
// 左上角四个圆形按钮切换板块，顺序固定：素材库 → 文案台 → 写作台 → 回收站。
// 不再显示「工作台」标题文字——入口名已经在侧边栏上。
// 素材库 = 原来的笔记库（VaultPage 原样复用）；
// 素材库切走后不卸载只隐藏，避免未保存的草稿和当前选中的文件丢掉。
// 回收站 = TrashBoard，读同一个库根但完全不依赖 VaultPage 内部状态。
// 顶栏 ⟳ 是「当前板块」的刷新：refreshTick 递增，各板块自己监听。

      /**
       * 文件树排序方式。id 必须与 Host 侧 vault.js 的 SORT_MODES 一致。
       *
       * 这里存 id 不存文案：文案走 t()，换语言不用动数据。
       */
      const SORT_OPTIONS = [
        { id: 'name', labelKey: 'vaultSortName' },
        { id: 'date', labelKey: 'vaultSortDate' },
        { id: 'size', labelKey: 'vaultSortSize' },
      ]

      /** 排序 id 白名单归一化：非法值回落 name，与 Host 侧同规则。 */
      function sortModeOf(value) {
        return SORT_OPTIONS.some((item) => item.id === value) ? value : 'name'
      }

      const WORKBENCH_TABS = [
        { id: 'vault', labelKey: 'tabVault', descKey: 'tabVaultDesc', icon: 'vault' },
        { id: 'copy', labelKey: 'tabCopy', descKey: 'tabCopyDesc', icon: 'pen' },
        { id: 'write', labelKey: 'tabWrite', descKey: 'tabWriteDesc', icon: 'book' },
      ]

      // 圆形按钮里的图标：纯 SVG path，不依赖图标字体或外部资源
      /*
       * 图标：全部取自 Lucide（https://lucide.dev，MIT 协议）。
       * 统一 24x24 viewBox、fill none、stroke-width 2 —— 细线条风格。
       * path 内联在这里：不引运行时图标库、不外部请求，单文件插件最省事。
       */
      const BOARD_ICONS = {
        // Lucide folder-closed —— 素材库
        vault: [
          'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        ],
        // Lucide pen-line —— 文案台
        pen: [
          'M12 20h9',
          'M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z',
        ],
        // Lucide book —— 写作台
        book: [
          'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20',
        ],
        // Lucide sliders-horizontal —— 创作控制台
        console: [
          'M21 4h-7',
          'M10 4H3',
          'M21 12h-9',
          'M8 12H3',
          'M21 20h-5',
          'M12 20H3',
          'M14 2v4',
          'M8 10v4',
          'M16 18v4',
        ],
        // Lucide palette —— 皮肤切换（墨枢暖色 / DSH 原生）
        palette: [
          'M12 2a10 10 0 0 0 0 20 1.5 1.5 0 0 0 1.5-1.5c0-.4-.15-.74-.4-1.01a1.5 1.5 0 0 1 1.12-2.49H16a6 6 0 0 0 6-6c0-4.97-4.48-9-10-9Z',
          'M7.5 10.5h.01',
          'M10.5 7.5h.01',
          'M15.5 7.5h.01',
          'M17.5 11.5h.01',
        ],
        // Lucide list-tree —— 右栏目录开关
        listTree: [
          'M21 12h-8',
          'M21 6H8',
          'M21 18h-8',
          'M3 6v4c0 1.1.9 2 2 2h3',
          'M3 10v6c0 1.1.9 2 2 2h3',
        ],
        // Lucide trash-2 —— 删除动作（右键菜单里的「删除」用）
        trash: [
          'M3 6h18',
          'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6',
          'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
          'M10 11v6',
          'M14 11v6',
        ],
        // Lucide history —— 回收站（顶栏入口用）
        // 语义是「可以回溯的过去」，比垃圾桶贴切：
        // 回收站不是「删除」，是「删掉但还能拿回来」。
        history: [
          'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8',
          'M3 3v5h5',
          'M12 7v5l4 2',
        ],
        // Lucide rotate-cw —— 刷新
        refresh: [
          'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8',
          'M21 3v5h-5',
        ],
        // Lucide folder —— 普通文件夹
        folder: [
          'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
        ],
        // Lucide file-text —— md 文件
        fileText: [
          'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z',
          'M14 2v4a2 2 0 0 0 2 2h4',
          'M10 9H8',
          'M16 13H8',
          'M16 17H8',
        ],
        // Lucide file —— 普通文本文件
        file: [
          'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z',
          'M14 2v4a2 2 0 0 0 2 2h4',
        ],
        // Lucide image —— 图片
        image: [
          'M16 5h6v14H2V5h6',
          'M8 5a2 2 0 1 1 4 0 2 2 0 0 1-4 0',
          'm2 15 5-5 4 4 3-3 5 5',
        ],
        // Lucide video —— 视频类（素材库固定分类的胶囊图标）
        video: [
          'M2 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z',
          'm16 10.5 4.5-3v9l-4.5-3',
        ],
        // Lucide music —— 音频类
        music: [
          'M9 18V5l12-2v13',
          'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
          'M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
        ],
        // Lucide chevrons-down-up —— 全部收起标题
        chevronsDownUp: [
          'm7 20 5-5 5 5',
          'm7 4 5 5 5-5',
        ],
        // Lucide chevrons-up-down —— 全部展开标题
        chevronsUpDown: [
          'm7 15 5 5 5-5',
          'm7 9 5-5 5 5',
        ],
        // Lucide search —— 查找
        search: [
          'M10.5 3.5a7 7 0 1 0 .01 14.01A7 7 0 0 0 10.5 3.5Z',
          'm20 20-4.2-4.2',
        ],
        // Lucide copy —— 复制全文
        copy: [
          'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z',
          'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2',
        ],
        // Lucide save —— 保存
        save: [
          'M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8A2 2 0 0 1 21 8.8V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
          'M17 21v-8H7v8',
          'M7 3v5h8',
        ],
        // Lucide check —— 勾选态
        check: ['M20 6 9 17l-5-5'],
        // Lucide a-large-small —— 字体（Aa）。字体下拉用它当按钮图标：
        // ① 「主题默认」四个字写在按钮上会被误读成「换主题」；
        // ② 旁边的复制 / 标注都是文本类动作，用 T 字形会混淆，Aa 才是字体选择器的通用符号。
        font: [
          'm15 16 2.536-7.328a1.02 1.02 1 0 1 1.928 0L22 16',
          'M15.697 14h5.606',
          'm2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16',
          'M3.304 13h6.392',
        ],
        // Lucide sparkles —— 自动排版
        sparkles: [
          'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z',
        ],
        // Lucide x —— 关闭
        x: ['M18 6 6 18', 'm6 6 12 12'],
        // Lucide house —— 库根
        house: [
          'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8',
          'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
        ],
        // Lucide archive —— 素材库（库级图标）
        archive: [
          'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8',
          'M10 12h4',
          'M3 4h18v4H3z',
        ],
        // Lucide lock —— 只读标记（电子书这类不能写回的文件）
        lock: [
          'M5 11h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z',
          'M7 11V7a5 5 0 0 1 10 0v4',
        ],
        // Lucide panel-left（照抄 DSH 侧边栏收起图标 panel-left-outline，16 网格按 1.5 缩放到 24）
        panelLeft: [
          'M20.25 2.25H3.75C2.92158 2.25 2.25 2.92158 2.25 3.75V20.25C2.25 21.0784 2.92158 21.75 3.75 21.75H20.25C21.0784 21.75 21.75 21.0784 21.75 20.25V3.75C21.75 2.92158 21.0784 2.25 20.25 2.25Z',
          'M8.25 2.25V21.75',
        ],
        // Lucide chevron-up / chevron-down —— 单段「往上收 / 往下收」（2026-11-25 大王要求）
        chevronUp: [
          'm18 15-6-6-6 6',
        ],
        chevronDown: [
          'm6 9 6 6 6-6',
        ],
        // Lucide book-open —— 写作库（库级图标）
        bookOpen: [
          'M12 7v14',
          'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z',
        ],
        // Lucide message-square —— 合并后的「会话 ▾」按钮
        chat: [
          'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
        ],
        // Lucide external-link —— 打开完整会话
        externalLink: [
          'M15 3h6v6',
          'M10 14 21 3',
          'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
        ],
        // Lucide plus —— 新建会话
        plus: [
          'M12 5v14',
          'M5 12h14',
        ],
      };


      // 工作台区域选择器：四个板块共用同一个工作区，切换板块不换区域
      /**
       * 顶栏的工作区选择器（真的能换库根）。
       *
       * 之前它只是个摆着看的胶囊：点上去没反应，真正的换目录按钮藏在素材库左栏里（⇄），
       * 两个入口一真一假，观感和行为都打架。现在把 ⇄ 删掉，唯一入口就是这里。
       *
       * 库根由 WorkbenchPage 持有并向下传，换成功后四个板块一起看新库。
       */
      function WorkspacePicker(props) {
        const t = props.t
        const root = props.root
        const open = props.open === true
        const label = root ? root.replace(/[\\/]+$/, '').split(/[\\/]/).pop() : t('wsPickTitle')
        return h(
          'div',
          { className: 'wb-ws-wrap' },
          h(
            'button',
            {
              type: 'button',
              className: 'wb-ws',
              'data-open': open,
              title: root ? `${t('wsLabel')}：${root}\n${t('wsPickTitle')}` : t('wsPickTitle'),
              'aria-label': t('wsPickTitle'),
              'aria-expanded': open ? 'true' : 'false',
              onClick: () => props.onToggle(),
            },
            h('svg', { className: 'wb-ws-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
              h('path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z' })),
            h('span', { className: 'wb-ws-name' }, label || t('wsLabel')),
            h('svg', { className: 'wb-ws-caret', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
              h('path', { d: 'm6 9 6 6 6-6' })),
          ),
          open
            ? h(
              'div',
              { className: 'wb-ws-pop' },
              h('div', { className: 'wb-ws-pop-h' }, t('wsPickHint')),
              h('input', {
                className: 'wb-ws-input',
                autoFocus: true,
                value: props.draft,
                placeholder: t('vaultPickPlaceholder'),
                onChange: (event) => props.onDraft(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    props.onApply()
                  } else if (event.key === 'Escape') {
                    event.preventDefault()
                    props.onToggle()
                  }
                },
              }),
              props.error !== '' ? h('div', { className: 'wb-ws-err' }, props.error) : null,
              h(
                'div',
                { className: 'wb-ws-actions' },
                h('button', { type: 'button', className: 'wb-ws-btn', onClick: () => props.onPick() }, t('wsPickManual')),
                h('button', { type: 'button', className: 'wb-ws-btn wb-ws-btn-primary', onClick: () => props.onApply() }, t('vaultSwitchConfirm')),
                h('button', { type: 'button', className: 'wb-ws-btn', onClick: () => props.onToggle() }, t('cancel')),
              ),
            )
            : null,
        )
      }

      /**
       * 图标组件。
       *
       * 默认用 .wb-sw-icon（顶栏 40px 圆里 20px 图标）；
       * 传 className 可覆盖成 .wb-ic（树/工具条里的 16px 小图标）。
       * stroke-width 2 是 Lucide 规范，细线条。
       */
      function BoardIcon(props) {
        const cls = typeof props.className === 'string' && props.className !== ''
          ? props.className
          : 'wb-sw-icon'
        return h(
          'svg',
          {
            className: cls,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            'stroke-width': 2,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'aria-hidden': 'true',
            focusable: false,
          },
          (BOARD_ICONS[props.name] || []).map((d, index) => h('path', { key: index, d })),
        )
      }

      /**
       * 公共阅读栏（2026-11-18）：文案台 / 写作台共用，观感照搬素材库 .vpb-bar。
       *
       * 为什么抽成组件：素材库那条 docBar 依赖十几个 state，每个板块各抄一遍就是三份重复。
       * 阅读设置读写同一份全局 reader-settings.json，切板块后设置连续。
       */
      /**
       * 通用文件树（2026-11-18）：文案台 / 写作台左栏共用。
       *
       * 观感照素材库（复用 .vp-tree-* 那套 CSS）：缩进、图标、展开箭头、右键菜单都一样。
       * 组件自己管展开状态与右键菜单，外部只给数据 + 回调。
       */
      function CopyTree(props) {
        const t = props.t
        const nodes = Array.isArray(props.nodes) ? props.nodes : []
        const activePath = typeof props.activePath === 'string' ? props.activePath : ''
        const [expanded, setExpanded] = useState(() => BOARD_MEMO.copy.expanded || {})
        /*
         * 需求5：把展开状态写回内存，供切板块回来时恢复。
         *
         * ⚠️ 跳过挂载时第一次 —— 否则「从没设置过」会被写成 {}，
         *    和用户「手动全部收起」的 {} 分不出来，切回来就不知道该展开还是收起。
         */
        const memoDirtyRef = useRef(false)
        useEffect(() => {
          if (!memoDirtyRef.current) { memoDirtyRef.current = true; return }
          BOARD_MEMO.copy.expanded = expanded
        }, [expanded])
        /*
         * 把实际展开状态上报给父组件（2026-11-18）。
         *
         * 为什么必须上报：按钮原来按 `expandSignal.mode` 显示「全部收起/展开」，
         * 那只是「下次点击要做什么」的瞬时命令，不是当前状态。
         * 切板块回来时 expandSignal 重置成 mode='all'（显示「全部收起」），
         * 而树的实际状态是从内存恢复的（可能全是收起的）—— 必然对不上。
         * 所以按钮文案必须读这里的真实状态。
         */
        useEffect(() => {
          if (typeof props.onExpandedChange === 'function') props.onExpandedChange(expanded)
        }, [expanded])
        /* 合并版 effect 内部用 didInitRef / lastSignalRef，不再需要 autoExpandRef */

        /*
         * 展开状态（2026-11-18 需求4 + 需求5 合并版）。
         *
         * 原来拆成两个 effect（信号 + 首次自动展开），它们是打架的：
         *   · 按钮按 expandSignal.mode='all' 显示「全部收起」，但 n=0 时被 return，树是收起的
         *   · 两个 effect 都 setExpanded，后执行的覆盖前面的，结果取决于 React 调度顺序
         *
         * 现在一条管完：
         *   ① 首次（树数据到达时）
         *      内存有记录 -> 恢复它（需求5：切板块回来是退出时的界面）
         *      内存没记录 -> 全展开（需求4：重启后的默认状态）
         *   ② 之后
         *      用户点「全部展开/收起」-> 按 mode 执行
         *      树重新加载（nodes 变）-> **不覆盖**用户手动设的状态
         *
         * 用 lastSignalRef 记住上次的信号值，才能区分「nodes 变了」和「用户点了按钮」。
         */
        const expandSignal = props.expandSignal || { n: 0, mode: 'all' }
        const didInitRef = useRef(false)
        const lastSignalRef = useRef('')

        useEffect(() => {
          if (nodes.length === 0) return

          const sig = expandSignal.n + ':' + expandSignal.mode
          const isFirst = !didInitRef.current
          const signalChanged = lastSignalRef.current !== sig

          /* ── 首次 ── */
          if (isFirst) {
            didInitRef.current = true
            lastSignalRef.current = sig
            if (BOARD_MEMO.copy.expanded !== undefined) {
              setExpanded(BOARD_MEMO.copy.expanded)
              return
            }
          } else if (!signalChanged) {
            /* 不是首次、用户也没点按钮 —— 只是树数据变了，别覆盖用户状态 */
            return
          } else {
            lastSignalRef.current = sig
          }

          const next = {}
          if (expandSignal.mode === 'all') {
            const walk = (list) => {
              for (const node of list || []) {
                if (node.type === 'dir') {
                  next[node.path] = true
                  walk(node.children)
                }
              }
            }
            walk(nodes)
          }
          setExpanded(next)
        }, [nodes.length, expandSignal.n, expandSignal.mode])
        /*
         * 新建命名行的落点目录（2026-11-26 大王要求）：
         * 以前那一行永远画在树顶、不管选中了哪个文件夹；现在按落点插进对应目录里。
         * 落点目录要是收起的，还得替用户展开 —— 否则输入框藏在看不见的地方。
         */
        const pendingDir = props.pending && typeof props.pending.dir === 'string' ? props.pending.dir : ''
        const treeRootPath = typeof props.rootPath === 'string' ? props.rootPath : ''
        useEffect(() => {
          if (pendingDir === '') return
          setExpanded((prev) => (prev[pendingDir] === true ? prev : { ...prev, [pendingDir]: true }))
        }, [pendingDir])
        const [ctxMenu, setCtxMenu] = useState(null)
        /* 文案区文件夹同级拖拽排序（2026-11-26：仅目录可拖，文件不排序） */
        const [dragFolder, setDragFolder] = useState(null)
        const [dropHint, setDropHint] = useState(null)
        const parentDirOf = (p) => {
          if (typeof p !== 'string') return ''
          const idx = p.lastIndexOf('/')
          return idx < 0 ? '' : p.slice(0, idx)
        }
        const siblingDirsOf = (parentPath) => {
          if (parentPath === treeRootPath) return nodes.filter((n) => n && n.type === 'dir').map((n) => n.name)
          const findIn = (list) => {
            for (const item of list || []) {
              if (!item || item.type !== 'dir') continue
              if (item.path === parentPath) return (item.children || []).filter((c) => c && c.type === 'dir').map((c) => c.name)
              const hit = findIn(item.children)
              if (hit !== null) return hit
            }
            return null
          }
          return findIn(nodes)
        }
        const finishDrop = (dragPath, targetPath, pos) => {
          if (typeof props.onReorder !== 'function') return
          const parent = parentDirOf(dragPath)
          if (parent === '' || parent !== parentDirOf(targetPath) || dragPath === targetPath) return
          const siblings = siblingDirsOf(parent)
          if (!Array.isArray(siblings) || siblings.length < 2) return
          const dragName = dragPath.slice(parent.length + 1)
          const targetName = targetPath.slice(parent.length + 1)
          const without = siblings.filter((name) => name !== dragName)
          const at = without.indexOf(targetName)
          if (at < 0) return
          without.splice(pos === 'after' ? at + 1 : at, 0, dragName)
          props.onReorder(parent, without)
        }

        /* 点外面 / 按 Esc 关右键菜单 */
        useEffect(() => {
          if (!ctxMenu) return undefined
          const onDown = (event) => {
            const node = event.target
            if (node && typeof node.closest === 'function' && node.closest('.vp-ctxmenu') !== null) return
            setCtxMenu(null)
          }
          const onKey = (event) => { if (event.key === 'Escape') setCtxMenu(null) }
          document.addEventListener('mousedown', onDown)
          document.addEventListener('keydown', onKey)
          return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
          }
        }, [ctxMenu])

        const openMenu = (event, node) => {
          event.preventDefault()
          event.stopPropagation()
          const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1920
          const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 1080
          const x = Math.min(event.clientX, Math.max(8, vw - 198))
          const y = Math.min(event.clientY, Math.max(8, vh - 220))
          setCtxMenu({ node, x, y })
        }

        const row = (node, depth) => {
          const isDir = node.type === 'dir'
          const isOpen = expanded[node.path] === true
          const isActive = activePath === node.path
          const name = node.name
          const isMarkdown = /\.(md|markdown)$/i.test(name)
          /*
           * 缩进：目录 6px 起、文件 22px 起（让文件比同级目录缩进一格），
           * 与素材库 .vp-tree-row 的 style.paddingLeft 规则一致。
           */
          const padLeft = (isDir ? 6 : 22) + depth * 14
          /*
           * 原地改名（2026-11-19 大王要求）：不再弹底部输入条，
           * 直接把这一行的名字换成输入框。Enter 提交、Esc 取消、失焦也提交。
           *
           * 为什么整行换成 div：树行本来是 <button>，<button> 里嵌 <input> 是非法内容模型，
           * 浏览器对嵌套交互元素处理不可靠（焦点被按钮抢走、回车触发按钮）。
           * 改名期间这行不做按钮，点哪都只作用于输入框。
           */
          const renamingThis = props.rename && props.rename.path === node.path
          /*
           * 只有目录才有展开箭头。文件行原来也画一个空 span（width 12px + gap 6px），
           * 名字比素材库同类行右移 18px（2026-11-19 大王反馈「文件位置太靠右」）。
           * 素材库的文件行本来就没有这个 span，这里跟它对齐。
           */
          const caretEl = isDir ? h('span', { className: 'vp-tree-caret' }, isOpen ? '▾' : '▸') : null
          const iconEl = h(
            'span',
            { className: 'vp-tree-icon' },
            h(BoardIcon, {
              /*
               * 图标：目录 folder、md 用 fileText、图片 image、其它 file。
               * 素材库还按库别分 archive/pen/bookOpen，这里只有一个库，不用区分。
               */
              name: isDir ? 'folder' : (node.image ? 'image' : isMarkdown ? 'fileText' : 'file'),
              className: 'wb-ic',
            }),
          )
          const rowStyle = { paddingLeft: padLeft + 'px' }
          const rowEl = renamingThis
            ? h(
              'div',
              { className: 'vp-tree-row vp-tree-row-edit', style: rowStyle },
              caretEl,
              iconEl,
              h('input', {
                className: 'vp-tree-input',
                autoFocus: true,
                value: props.rename.value,
                onClick: (event) => event.stopPropagation(),
                onChange: (event) => props.rename.onValue(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') { event.preventDefault(); props.rename.commit() }
                  else if (event.key === 'Escape') { event.preventDefault(); props.rename.cancel() }
                },
                onBlur: () => props.rename.commit(),
              }),
            )
            : h(
              'button',
              {
                type: 'button',
                className: 'vp-tree-row',
                'data-active': isActive,
                'data-kind': isDir ? 'dir' : 'file',
                'data-dragging': isDir && dragFolder !== null && dragFolder.path === node.path ? 'true' : undefined,
                'data-drop': isDir && dropHint !== null && dropHint.path === node.path ? dropHint.pos : undefined,
                draggable: isDir,
                onDragStart: isDir ? (event) => {
                  event.stopPropagation()
                  setDragFolder({ path: node.path, parent: parentDirOf(node.path) })
                  setDropHint(null)
                  if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', node.path) }
                } : undefined,
                onDragOver: isDir ? (event) => {
                  if (dragFolder === null || dragFolder.path === node.path) return
                  if (dragFolder.parent !== parentDirOf(node.path)) return
                  event.preventDefault()
                  event.stopPropagation()
                  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
                  const rect = event.currentTarget.getBoundingClientRect()
                  const pos = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                  setDropHint((prev) => (prev && prev.path === node.path && prev.pos === pos ? prev : { path: node.path, pos }))
                } : undefined,
                onDragLeave: isDir ? () => {
                  setDropHint((prev) => (prev && prev.path === node.path ? null : prev))
                } : undefined,
                onDrop: isDir ? (event) => {
                  if (dragFolder === null || dragFolder.path === node.path) return
                  if (dragFolder.parent !== parentDirOf(node.path)) return
                  event.preventDefault()
                  event.stopPropagation()
                  const rect = event.currentTarget.getBoundingClientRect()
                  const pos = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                  const fromPath = dragFolder.path
                  setDragFolder(null)
                  setDropHint(null)
                  finishDrop(fromPath, node.path, pos)
                } : undefined,
                onDragEnd: isDir ? () => { setDragFolder(null); setDropHint(null) } : undefined,
                style: rowStyle,
                title: node.path,
                onClick: () => {
                  setCtxMenu(null)
                  if (isDir) {
                    setExpanded((prev) => ({ ...prev, [node.path]: !prev[node.path] }))
                    if (typeof props.onPickDir === 'function') props.onPickDir(node)
                  } else if (typeof props.onPick === 'function') {
                    props.onPick(node)
                  }
                },
                onContextMenu: (event) => openMenu(event, node),
              },
              depth > 0 ? h('span', { className: 'vp-guides', style: { left: '12px', width: (depth * 14) + 'px' } }, Array.from({ length: depth }, (ignored, guideIndex) => h('i', { key: guideIndex, className: 'vp-guide' }))) : null,
              caretEl,
              iconEl,
              h('span', { className: 'vp-tree-name' }, isDir ? name : name.replace(/\.(md|markdown)$/i, '')),
            )
          const kids = isDir && Array.isArray(node.children) ? node.children : []
          const pendingHere = isDir && pendingDir === node.path ? pendingRowFor(depth + 1) : null
          return h(
            'div',
            { key: node.path, className: isDir ? 'vp-tree-dir' : undefined },
            rowEl,
            isDir && isOpen
              ? [
                pendingHere,
                kids.length > 0
                  ? kids.map((child) => row(child, depth + 1))
                  : (pendingHere === null
                    ? h('div', { className: 'vp-tree-empty', style: { paddingLeft: (30 + depth * 14) + 'px' } }, t('vaultEmptyDir'))
                    : null),
              ]
              : null,
          )
        }

        /*
         * 新建命名行（2026-11-24 大王要求：所有新建都要「确认 / 取消」）。
         * 输入框预填默认名，点「确定」或回车才真的建；取消 / Esc / 留空都不写盘。
         * 2026-11-26：改成按落点目录取缩进 —— 建在哪个文件夹里，就缩进到那一层的子行位置。
         */
        const pendingRowFor = (depth) => {
          if (!props.pending) return null
          const isDir = props.pending.kind === 'dir'
          return h(
            'div',
            { key: '__create__', className: 'vp-tree-row vp-tree-row-edit', style: { paddingLeft: ((isDir ? 6 : 22) + depth * 14) + 'px' } },
            h('span', { className: 'vp-tree-icon' }, h(BoardIcon, { name: isDir ? 'folder' : 'fileText', className: 'wb-ic' })),
            h('input', {
              className: 'vp-tree-input',
              autoFocus: true,
              value: props.pending.value,
              placeholder: t('vaultNamePrompt'),
              'aria-label': t('vaultNamePrompt'),
              onClick: (event) => event.stopPropagation(),
              onChange: (event) => props.pending.onValue(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); props.pending.commit() }
                else if (event.key === 'Escape') { event.preventDefault(); props.pending.cancel() }
              },
            }),
            h('button', {
              type: 'button',
              className: 'vp-newrow-go',
              onClick: (event) => { event.preventDefault(); event.stopPropagation(); props.pending.commit() },
            }, t('ok')),
            h('button', {
              type: 'button',
              className: 'vp-newrow-x',
              onClick: (event) => { event.preventDefault(); event.stopPropagation(); props.pending.cancel() },
            }, t('cancel')),
          )
        }

        /* 落点就是根目录时，命名行画在最上面（跟以前一样） */
        const rootPendingRow = props.pending && pendingDir === treeRootPath ? pendingRowFor(0) : null
        return h(
          'div',
          {
            className: 'vp-treelist',
            style: { padding: '2px 8px 10px' },
            /* 点树里的空白处 = 取消选中（2026-11-26 大王要求） */
            onClick: (event) => {
              if (event.target !== event.currentTarget) return
              if (typeof props.onClearPick === 'function') props.onClearPick()
            },
          },
          nodes.length === 0 && rootPendingRow === null
            ? h('div', { className: 'vp-tree-empty' }, t('vaultEmptyDir'))
            : [rootPendingRow, ...nodes.map((node) => row(node, 0))],
          ctxMenu
            ? h(
              'div',
              {
                className: 'vp-ctxmenu',
                style: { left: ctxMenu.x + 'px', top: ctxMenu.y + 'px' },
                onMouseDown: (event) => event.stopPropagation(),
                onContextMenu: (event) => event.preventDefault(),
              },
              h('div', { className: 'vp-ctxmenu-h' }, ctxMenu.node.name),
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const node = ctxMenu.node
                  setCtxMenu(null)
                  if (typeof props.onRename === 'function') props.onRename(node)
                },
              }, t('vaultRename')),
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const node = ctxMenu.node
                  setCtxMenu(null)
                  if (typeof props.onMove === 'function') props.onMove(node)
                },
              }, t('vaultMoveTo')),
              /* 复制绝对路径（2026-11-22）：文件夹与文件都支持 */
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const node = ctxMenu.node
                  setCtxMenu(null)
                  if (typeof props.onCopyPath === 'function') props.onCopyPath(node)
                },
              }, t('vaultCopyPath')),
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const node = ctxMenu.node
                  setCtxMenu(null)
                  if (typeof props.onCopyFile === 'function') props.onCopyFile(node)
                },
              }, t('vaultCopyFile')),
              /* 打开文件夹（2026-11-24 大王要求：从顶栏挪进右键菜单） */
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const node = ctxMenu.node
                  setCtxMenu(null)
                  void openFolderAt(node.path)
                },
              }, t('vaultOpenFolder')),
              h('i', { className: 'vp-ctxmenu-sep' }),
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item vp-ctxmenu-danger',
                onClick: () => {
                  const node = ctxMenu.node
                  setCtxMenu(null)
                  if (typeof props.onDelete === 'function') props.onDelete(node)
                },
              }, t('vaultDelete')),
            )
            : null,
        )
      }
      function ReaderBar(props) {
        const t = props.t
        const hasDoc = props.hasDoc === true
        const infoText = typeof props.infoText === 'string' ? props.infoText : ''
        const saveState = typeof props.saveState === 'string' ? props.saveState : 'idle'

        const [fontSize, setFontSize] = useState(RF_SIZE_DEFAULT)
        const [font, setFont] = useState('')
        const [line, setLine] = useState(RF_LINE_DEFAULT)
        const [bg, setBg] = useState('')
        const [ready, setReady] = useState(false)
        const readerDirtyFlag = useRef(false)
        const [openMenu, setOpenMenu] = useState('')

        /* 首次拉全局阅读设置 */
        useEffect(() => {
          let alive = true
          vaultApiGet('/settings')
            .then((data) => {
              if (!alive || !data || typeof data !== 'object') return
              setFontSize(clampInt(data.fontSize, RF_SIZE_MIN, RF_SIZE_MAX, RF_SIZE_DEFAULT))
              setFont(readerFontOf(data.fontFamily))
              setLine(readerLineOf(data.lineHeight))
              setBg(readerBgOf(data.background))
              setReady(true)
            })
            .catch(() => { if (alive) setReady(true) })
          return () => { alive = false }
        }, [])

        /* 用户动过才回写 */
        useEffect(() => {
          if (!ready || !readerDirtyFlag.current) return
          void vaultApiPost('/settings', {
            fontFamily: font,
            fontSize,
            lineHeight: line,
            background: bg,
          }).catch(() => {})
        }, [ready, font, fontSize, line, bg])

        /*
         * 把当前阅读设置报给父组件（2026-11-18）：
         * 文案台/写作台的正文要跟着字号/字体/行距/底色变，
         * 而状态在 ReaderBar 内部，所以得回调上去。
         */
        useEffect(() => {
          if (!ready) return
          if (typeof props.onReader !== 'function') return
          props.onReader({ fontSize, font, line, bg })
        }, [ready, fontSize, font, line, bg])

        /*
         * 历史版本（2026-11-19 大王要求）：
         * 文案区 / 写作区原来只有素材区能看历史版本，这里补上。
         * 数据源是同一个接口 —— 保存前 Host 会自动把旧内容留一份（5 分钟内最多一份）。
         */
        const docPath = typeof props.docPath === 'string' ? props.docPath : ''
        const [allFolded, setAllFolded] = useState(false)
        useEffect(() => { setAllFolded(false) }, [docPath])
        const [snaps, setSnaps] = useState([])
        const [snapError, setSnapError] = useState('')

        /* 展开「历史版本」时才去拉，不展开不发请求 */
        useEffect(() => {
          if (openMenu !== 'history') return undefined
          if (docPath === '') {
            setSnaps([])
            return undefined
          }
          let alive = true
          setSnapError('')
          vaultApiGet('/snapshots?path=' + encodeURIComponent(docPath))
            .then((data) => {
              if (alive) setSnaps(Array.isArray(data.items) ? data.items : [])
            })
            .catch((err) => {
              if (!alive) return
              setSnaps([])
              setSnapError(messageOf(err))
            })
          return () => { alive = false }
        }, [openMenu, docPath])

        /* 用某一份快照覆盖当前文件；先确认，成功后让父组件重读正文 */
        const restoreSnap = async (name) => {
          if (docPath === '') return
          if (!(await confirmDialog(t('vaultSnapshotRestoreConfirm'), { danger: true }))) return
          try {
            await vaultApiPost('/snapshot-restore', { path: docPath, name })
            if (typeof props.onRestored === 'function') await props.onRestored()
          } catch (err) {
            setSnapError(messageOf(err))
          }
        }

        /* 点工具栏外面收起下拉 */
        useEffect(() => {
          if (openMenu === '') return undefined
          const onDown = (event) => {
            const node = event.target
            if (node && typeof node.closest === 'function' && node.closest('.vpb-bar') !== null) return
            setOpenMenu('')
          }
          document.addEventListener('mousedown', onDown)
          return () => document.removeEventListener('mousedown', onDown)
        }, [openMenu])

        const drop = (key, label, title, items, current, onPick, icon, align) =>
          h(
            'div',
            { className: 'vpb-drop', key, 'data-align': align === 'right' ? 'right' : undefined },
            h(
              'button',
              {
                type: 'button',
                className: 'vpb-pill vpb-dropbtn',
                'data-open': openMenu === key ? 'true' : 'false',
                title,
                'aria-haspopup': 'listbox',
                'aria-expanded': openMenu === key ? 'true' : 'false',
                onClick: () => setOpenMenu((open) => (open === key ? '' : key)),
                'aria-label': title,
              },
              // 同上（2026-11-26）：文案台的底色下拉也换成半黑半白的圆
              key === 'bg'
                ? h('span', { className: 'vpb-contrast', 'aria-hidden': 'true' })
                : h(
                  Fragment,
                  null,
                  icon === undefined || icon === '' ? null : h(BoardIcon, { name: icon, className: 'wb-ic-xs' }),
                  h('span', { className: 'vpb-droplabel' }, label),
                  h('span', { className: 'vpb-caret' }, '▾'),
                ),
            ),
            openMenu === key
              ? h(
                'div',
                { className: 'vpb-menu', role: 'listbox' },
                items.map((item) => h(
                  'button',
                  {
                    key: item.id === '' ? '__auto__' : item.id,
                    type: 'button',
                    className: 'vpb-menu-item',
                    role: 'option',
                    'data-on': item.id === current ? 'true' : 'false',
                    'aria-selected': item.id === current ? 'true' : 'false',
                    onClick: () => { setOpenMenu(''); onPick(item.id) },
                  },
                  h('span', { className: 'vpb-menu-t' }, item.label),
                  h(
                    'span',
                    { className: 'vpb-menu-check' },
                    item.id === current ? h(BoardIcon, { name: 'check', className: 'wb-ic-xs' }) : '',
                  ),
                )),
              )
              : null,
          )

        const fontItems = READER_FONTS.map((item) => ({ id: item.id, label: t(item.labelKey) }))
        const lineItems = ['1.5', '1.75', '1.85', '2', '2.2'].map((value) => ({ id: value, label: value }))
        const bgItems = READER_BACKGROUNDS.map((item) => ({ id: item.id, label: t(item.labelKey) }))
        const labelOf = (items, id) => {
          const hit = items.find((item) => item.id === id)
          return hit === undefined ? String(id) : hit.label
        }
        /* 字号：12~28 每档一项，和素材区同一套规则（大王要求三界面一致） */
        const sizeItems = []
        for (let px = RF_SIZE_MIN; px <= RF_SIZE_MAX; px += 1) sizeItems.push({ id: String(px), label: px + 'px' })

        return h(
          'div',
          { className: 'vpb-bar', 'data-menu': openMenu === '' ? 'false' : 'true' },
          h(
            'span',
            { className: hasDoc ? 'vpb-info' : 'vpb-info vpb-info-empty', title: infoText },
            hasDoc ? infoText : t('vaultSelectFirst'),
          ),
          h('i', { className: 'vpb-sep' }),
          h(
            'div',
            { className: 'vpb-grp' },
            drop('size', fontSize + 'px', t('readerZoom'), sizeItems, String(fontSize), (id) => {
              readerDirtyFlag.current = true
              setFontSize(clampInt(Number(id), RF_SIZE_MIN, RF_SIZE_MAX, RF_SIZE_DEFAULT))
            }),
            drop('font', font === '' ? '' : labelOf(fontItems, font), t('readerFont'), fontItems, font, (id) => {
              readerDirtyFlag.current = true
              setFont(readerFontOf(id))
            }, 'font'),
            drop('line', t('readerLine'), t('readerLine'), lineItems, String(line), (id) => {
              readerDirtyFlag.current = true
              setLine(readerLineOf(id))
            }),
            drop('bg', t('readerBg'), t('readerBg'), bgItems, bg, (id) => {
              readerDirtyFlag.current = true
              setBg(readerBgOf(id))
            }),
          ),
          h('span', { className: 'vpb-spacer' }),
          saveState === 'saving'
            ? h('span', { className: 'vpb-state', 'data-state': 'saving' }, t('vaultSaving'))
            : saveState === 'error'
              ? h('span', { className: 'vpb-state', 'data-state': 'error' }, t('vaultSaveFailed'))
              : null,
          h(
            'div',
            { className: 'vpb-grp' },
            h(
              'button',
              {
                type: 'button',
                className: 'vpb-pill vpb-ib vpb-ib-icon',
                disabled: !hasDoc,
                'data-active': allFolded ? 'true' : 'false',
                title: allFolded ? t('readerUnfoldAll') : t('readerFoldAll'),
                'aria-label': allFolded ? t('readerUnfoldAll') : t('readerFoldAll'),
                onClick: (event) => {
                  const next = !allFolded
                  toggleAllHeadings(event.currentTarget.closest('.cb-doc, .wbg-doc, .vp-doc'), next)
                  setAllFolded(next)
                },
              },
              h(BoardIcon, { name: allFolded ? 'chevronsUpDown' : 'chevronsDownUp', className: 'wb-ic' }),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'vpb-pill vpb-ib vpb-ib-icon',
                disabled: !hasDoc,
                title: t('docFind'),
                'aria-label': t('docFind'),
                onClick: () => props.onFind(),
              },
              h(BoardIcon, { name: 'search', className: 'wb-ic' }),
            ),
            typeof props.onInsertImage === 'function'
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'vpb-pill vpb-ib vpb-ib-icon',
                    disabled: !hasDoc,
                    title: '插入图片（默认打开素材/图片）',
                    'aria-label': '插入图片',
                    onMouseDown: (event) => event.preventDefault(),
                    onClick: () => props.onInsertImage(),
                  },
                  h(BoardIcon, { name: 'image', className: 'wb-ic' }),
                )
              : null,
            typeof props.onAutoFormat === 'function'
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'vpb-pill vpb-ib vpb-ib-icon',
                    disabled: !hasDoc,
                    title: '自动排版（段首加两空格）',
                    'aria-label': '自动排版',
                    onClick: () => props.onAutoFormat(),
                  },
                  h(BoardIcon, { name: 'sparkles', className: 'wb-ic' }),
                )
              : null,
                        h(
              'button',
              {
                type: 'button',
                className: 'vpb-pill vpb-ib vpb-ib-icon',
                disabled: !hasDoc,
                title: t('vaultCopyAll'),
                'aria-label': t('vaultCopyAll'),
                onClick: () => props.onCopy(),
              },
              h(BoardIcon, { name: 'copy', className: 'wb-ic' }),
            ),
            hasDoc
              ? drop(
                  'history',
                  '',
                  t('vaultHistory'),
                  snapError !== ''
                    ? [{ id: '__err__', label: snapError }]
                    : snaps.length === 0
                      ? [{ id: '__empty__', label: t('vaultHistoryEmpty') }]
                      : snaps.map((item) => ({
                          id: item.name,
                          label:
                            String(item.stamp).replace('T', ' ').slice(5, 16) +
                            ' · ' +
                            Math.max(1, Math.round((item.size || 0) / 1024)) +
                            ' KB',
                        })),
                  '',
                  (id) => {
                    if (id === '__empty__' || id === '__err__') return
                    void restoreSnap(id)
                  },
                  'history',
                  'right',
                )
              : null,
          ),
        )
      }
      /**
       * 下拉菜单宽度（2026-11-18 大王要求去掉快捷键后收窄）。
       * 去掉了「Ctrl N / Ctrl ⇧ N」那一列，137px 够放「新建 md 文件」。
       */
      const DROP_W = 137

      /**
       * 算下拉菜单的 fixed 坐标：右对齐锚点按钮，自动夹在视口内。
       *
       * 为什么用 fixed：absolute 会被祖先的 overflow 裁掉、被祖先的层叠上下文困住
       * （素材库的下拉原来就被树面板和标题行困住，右侧阅读栏一挡就看不见）。
       * fixed 只受视口约束，再夹一下左右边界就绝不会被遮。
       */
      function dropPositionOf(btn, width) {
        if (!btn || typeof btn.getBoundingClientRect !== 'function') return null
        const rect = btn.getBoundingClientRect()
        let left = rect.right - width
        const margin = 8
        if (left < margin) left = margin
        if (left + width > window.innerWidth - margin) left = window.innerWidth - margin - width
        return { left: Math.round(left), top: Math.round(rect.bottom + 4) }
      }
      function unscope(key) {
        if (typeof key !== 'string') return ''
        const at = key.indexOf('::')
        return at < 0 ? key : key.slice(0, at)
      }

      function boardOf(key) {
        if (typeof key !== 'string') return ''
        const at = key.indexOf('::')
        if (at < 0) return ''
        const rest = key.slice(at + 2)
        const next = rest.indexOf('::')
        return next < 0 ? rest : rest.slice(0, next)
      }

      function joinBoardDir(base, board) {
        if (typeof base !== 'string' || base === '') return ''
        const sub = board === 'copy' ? '文案' : board === 'write' ? '写作' : board === 'vault' ? '素材' : ''
        if (sub === '') return base
        const sep = base.indexOf('\\') >= 0 && base.indexOf('/') < 0 ? '\\' : '/'
        return base.replace(/[\\/]+$/, '') + sep + sub
      }

      function boardDirOf(key) {
        return joinBoardDir(unscope(key), boardOf(key))
      }

      /** 自动排版：清理多余空行与行尾空格，并在普通正文段落首行加两个全角空格（跳过标题/列表/引用/代码块/表格等块级格式）。 */
      function autoFormatMarkdown(text) {
        if (typeof text !== 'string' || text === '') return text
        const lines = text.replace(/\r\n/g, '\n').split('\n')
        const out = []
        let inFrontMatter = false
        let inCode = false
        let blankRun = 0
        for (let i = 0; i < lines.length; i += 1) {
          const raw = lines[i]
          if (i === 0 && raw.trim() === '---') {
            inFrontMatter = true
            out.push(raw)
            continue
          }
          if (inFrontMatter) {
            out.push(raw)
            if (raw.trim() === '---') inFrontMatter = false
            continue
          }
          if (/^\s*(?:```|~~~)/.test(raw)) {
            inCode = !inCode
            blankRun = 0
            out.push(raw.replace(/[ \t]+$/g, ''))
            continue
          }
          if (inCode) {
            out.push(raw)
            continue
          }
          const trimmedRight = raw.replace(/[ \t]+$/g, '')
          if (trimmedRight.trim() === '') {
            blankRun += 1
            if (blankRun <= 1 && out.length > 0) out.push('')
            continue
          }
          blankRun = 0
          const isBlock = /^\s*(?:#{1,6}\s|>\s?|[-*+]\s|\d+\.\s|[-*_]{3,}\s*$|\||!\[|<)/.test(trimmedRight)
          if (isBlock) {
            out.push(trimmedRight)
          } else {
            const body = trimmedRight.replace(/^[\u3000 \t]+/g, '')
            out.push('\u3000\u3000' + body)
          }
        }
        while (out.length > 0 && out[out.length - 1] === '') out.pop()
        return out.join('\n') + (text.endsWith('\n') ? '\n' : '')
      }

      function insertImageSnippet(prev, snippet, sel) {
        const source = String(prev || '')
        if (sel && typeof sel.start === 'number' && typeof sel.end === 'number') {
          const from = Math.max(0, Math.min(sel.start, source.length))
          const to = Math.max(from, Math.min(sel.end, source.length))
          const before = source.slice(0, from)
          const after = source.slice(to)
          const lead = before === '' || before.endsWith('\n') ? '' : '\n'
          const tail = after === '' || after.startsWith('\n') ? '' : '\n'
          return before + lead + snippet + tail + after
        }
        return source === '' || source.endsWith('\n') ? source + snippet + '\n' : source + '\n' + snippet + '\n'
      }

      /** 打开系统图片选择器（默认定位到当前库根 素材/图片）；无原生选择器时退回浏览器文件选择。 */
      async function pickImageFromVault(onPicked, onError) {
        try {
          const res = await vaultApiPost('/pick-image', {})
          if (res && res.cancelled) return
          if (res && typeof res.path === 'string' && res.path !== '') {
            onPicked(res.path, res.name || 'image')
            return
          }
          if (res && res.unsupported) {
            const input = document.createElement('input')
            input.type = 'file'
            input.accept = 'image/*'
            input.onchange = async () => {
              const file = input.files && input.files[0]
              if (!file) return
              try {
                const rel = await uploadPastedImage(file)
                onPicked(rel, file.name || 'image')
              } catch (err) {
                if (typeof onError === 'function') onError(err)
              }
            }
            input.click()
          }
        } catch (err) {
          if (typeof onError === 'function') onError(err)
        }
      }

      function WorkbenchPage(props) {
        const t = props.t
        const ctx = props.ctx
        /* 切到工作台外再切回来要落回原板块（2026-11-19 大王要求） */
        const [tab, setTab] = useState(memoOfTab)
        useEffect(() => {
          BOARD_MEMO.workbench.tab = tab
        }, [tab])
        /*
         * 已访问过的板块：访问过一次就常驻挂载，切走再切回来组件状态还在。
         * 2026-11-19：这个集合也要进内存 —— 切到会话页时整个工作台被卸载，
         * 重挂时若退回 { vault: true }，之前打开的文案区/写作区会被卸载，
         * 里面的稿件与草稿又没了（等于没做）。
         */
        const [mounted, setMounted] = useState(memoOfMounted)
        useEffect(() => {
          BOARD_MEMO.workbench.mounted = mounted
        }, [mounted])
        const [root, setRoot] = useState(null)
        /** 顶栏 ⟳ 的计数器：+1 时由当前板块自己决定刷新什么。 */
        const [refreshTick, setRefreshTick] = useState(0)
        const [boardConsoleOpen, setBoardConsoleOpen] = useState({ vault: false, copy: false, write: false })
        /* 墨枢 Studio 皮肤开关（默认墨枢暖色，可一键切回 DSH 原生并持久化） */
        const [skin, setSkin] = useState(() => {
          try {
            const saved = window.localStorage.getItem('dsh-notes:wbSkin')
            return saved === 'native' ? 'native' : 'moshu'
          } catch { return 'moshu' }
        })
        useEffect(() => {
          try { window.localStorage.setItem('dsh-notes:wbSkin', skin) } catch {}
        }, [skin])
        // ── 顶栏工作区选择器 ──
        const [wsOpen, setWsOpen] = useState(false)
        const [wsDraft, setWsDraft] = useState('')
        const [wsError, setWsError] = useState('')
        /** 换库根：写服务端成功后更新本地 root，并 ++refreshTick 让板块重拉。 */
        const applyRootTo = async (nextInput) => {
          setWsError('')
          const next = typeof nextInput === 'string' ? nextInput.trim() : ''
          if (next === '') {
            setWsError(t('vaultSwitchEmpty'))
            return
          }
          if (typeof root === 'string' && root !== '' && next !== root) {
            const ok = await confirmDialog('更换工作区域将断开当前面板的会话绑定（原会话仍保留在 DSH 左侧会话列表中），确定切换到新目录吗？', {
              confirmLabel: '确定切换',
              cancelLabel: '取消',
            })
            if (!ok) return
          }
          try {
            const saved = await vaultApiPost('', { root: next })
            const value = saved && typeof saved.root === 'string' ? saved.root : next
            setRoot(value)
            setWsOpen(false)
            setRefreshTick((tick) => tick + 1)
          } catch (err) {
            setWsError(messageOf(err))
          }
        }

        /** 弹层里的「切换到这个目录」：用手工填的 draft。 */
        const applyRoot = async () => applyRootTo(wsDraft)

        /**
         * 工作台区域点一下：优先弹系统选目录（客户端 uiWorkspace 走 Host 原生对话框）。
         *
         * 拿不到原生选择器时（远程浏览器、headless 组合）退回手工输入弹层 ——
         * 不假装成功，也不让这个入口变成死按钮。
         */
        const pickRoot = async () => {
          let service
          try {
            service = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined
          } catch {
            service = undefined
          }
          if (!service || typeof service.pickDirectory !== 'function') {
            setWsDraft(typeof root === 'string' ? root : '')
            setWsError('')
            setWsOpen(true)
            return
          }
          let picked
          try {
            picked = await service.pickDirectory()
          } catch (err) {
            /* 选目录失败就打开手工输入，不把错误吞掉 */
            setWsDraft(typeof root === 'string' ? root : '')
            setWsError(messageOf(err))
            setWsOpen(true)
            return
          }
          if (typeof picked !== 'string' || picked.trim() === '') return // 用户点了取消
          await applyRootTo(picked)
        }

        // 素材库的库根就是工作台区域：读出来给选择器显示，
        // 四个板块共用这一个值，切换板块不重新读。
        useEffect(() => {
          let alive = true
          // 复用笔记库现成的请求通道，不另拼 URL：
          // VAULT_API 的约定、同源凭据和错误处理都在它里面。
          vaultApiGet("/root")
            .then((data) => {
              if (!alive) return
              if (data && typeof data.root === "string") setRoot(data.root)
            })
            .catch(() => {
              // 读不到库根不影响界面，选择器退化成提示文案
            })
          return () => {
            alive = false
          }
        }, [])

        const activeBoardConsole = tab !== 'trash' && boardConsoleOpen[tab] === true
        return h(
          'div',
          { className: 'dn-root wb-root', 'data-skin': skin },
          h(
            'header',
            { className: 'dn-header wb-header' },
            h(
              'nav',
              { className: 'wb-switch', role: 'tablist', 'aria-label': t('panel') },
              WORKBENCH_TABS.map((item) => {
                const isThisTab = tab === item.id
                const isConOpen = boardConsoleOpen[item.id] === true
                return h(
                  'button',
                  {
                    key: item.id,
                    type: 'button',
                    role: 'tab',
                    'aria-selected': isThisTab && !isConOpen ? 'true' : 'false',
                    'data-active': isThisTab ? 'true' : 'false',
                    'data-board': item.id,
                    className: 'wb-sw',
                    title: t(item.descKey),
                    onClick: () => {
                      setTab(item.id)
                      setBoardConsoleOpen((prev) => ({ ...prev, [item.id]: false }))
                      setMounted((prev) => (prev[item.id] === true ? prev : { ...prev, [item.id]: true }))
                    },
                  },
                  h(BoardIcon, { name: item.icon }),
                  h('span', { className: 'wb-sw-label' }, t(item.labelKey)),
                )
              }),
            ),
            /*
             * 顶栏排法（2026-11-18 重排，按 shadcn 的分组 + 统一高度）：
             *
             *   〔素材库 文案台 写作台〕 │ [⟳]  [工作区选择器] │ [🗑]
             *       板块切换（主）        次要动作 + 上下文        去处
             *
             * 为什么这么分：
             *   · 板块切换是「主操作」，用 40px 圆形 + 下方文字，视觉最重
             *   · 刷新是「次要动作」，用 32px 紧凑图标（与选择器同高），
             *     不再带文字占一整行高；提示走 title
             *   · 打开文件夹挪进了左栏右键菜单（2026-11-24 大王要求）
             *   · 工作区选择器是「当前上下文」，和次要动作同组
             *   · 回收站是「去处」不是板块，单独靠右，和前面用竖线隔开
             */
            h('span', { className: 'dn-spacer' }),
            tab !== 'trash'
              ? h(
                'button',
                {
                  type: 'button',
                  className: 'wb-console-btn',
                  'data-active': activeBoardConsole ? 'true' : 'false',
                  title: activeBoardConsole ? '返回正文工作区' : '打开当前板块控制台（Agent 配置、技能管理、运行概览）',
                  onClick: () => {
                    setBoardConsoleOpen((prev) => ({ ...prev, [tab]: !prev[tab] }))
                  },
                },
                h(BoardIcon, { name: 'console', className: 'wb-ic-sm' }),
                h('span', null, '控制台'),
              )
              : null,
            h(WorkspacePicker, {
              t,
              root,
              open: wsOpen,
              draft: wsDraft,
              error: wsError,
              /* 点一下直接弹系统选目录；拿不到原生选择器才展开手工输入弹层 */
              onToggle: () => {
                if (wsOpen) {
                  setWsOpen(false)
                  setWsError('')
                  return
                }
                void pickRoot()
              },
              onDraft: (value) => setWsDraft(value),
              onApply: () => void applyRoot(),
              onPick: () => void pickRoot(),
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'wb-iconbtn wb-skin-btn',
                'data-active': skin === 'moshu' ? 'true' : 'false',
                title: skin === 'moshu' ? '当前皮肤：墨枢暖色（点击切回 DSH 原生）' : '当前皮肤：DSH 原生（点击切换墨枢暖色）',
                'aria-label': '切换工作台皮肤',
                onClick: () => setSkin((cur) => (cur === 'moshu' ? 'native' : 'moshu')),
              },
              h(BoardIcon, { name: 'palette', className: 'wb-ic' }),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'wb-iconbtn',
                title: t('vaultReload'),
                'aria-label': t('vaultReload'),
                onClick: () => setRefreshTick((tick) => tick + 1),
              },
              h(BoardIcon, { name: 'refresh', className: 'wb-ic' }),
            ),
            /* 回收站：「去处」不是板块，竖线隔开、单独靠右 */
            h('i', { className: 'wb-hsep' }),
            h(
              'button',
              {
                type: 'button',
                className: 'wb-iconbtn',
                'data-active': tab === 'trash',
                title: t('tabTrashDesc'),
                'aria-label': t('tabTrash'),
                onClick: () => setTab(tab === 'trash' ? 'vault' : 'trash'),
              },
              h(BoardIcon, { name: 'trash', className: 'wb-ic' }),
            ),
          ),
          h(
            'div',
            { className: 'wb-body' },
            h(
              'div',
              { className: 'wb-pane', hidden: tab !== 'vault' },
              h(VaultPage, { t, ctx, embedded: true, root, refreshTick, onVaultMutated: () => setRefreshTick((tk) => tk + 1), onOpenTrash: () => setTab('trash'), consoleOpen: boardConsoleOpen.vault, onSetConsoleOpen: (v) => setBoardConsoleOpen((p) => ({ ...p, vault: Boolean(v) })) }),
            ),
            tab === 'trash' ? h(TrashBoard, { t, root, refreshTick }) : null,
            /*
             * 文案区 / 写作区：首次进入后常驻挂载（2026-11-19 大王报「切回去又是首页」）。
             * 原来写 tab === 'copy' ? h(CopyBoard…) : null —— 一离开就卸载，
             * 打开的稿件、草稿、阅读/编辑模式、写作项目与章节全丢，只剩一个路径空壳。
             * 现在首次访问后不再卸载，只用 hidden 切显隐（素材区一直这么做）。
             */
            mounted.copy ? h(CopyBoard, { t, ctx, root, refreshTick, onVaultMutated: () => setRefreshTick((tk) => tk + 1), hidden: tab !== 'copy', consoleOpen: boardConsoleOpen.copy, onSetConsoleOpen: (v) => setBoardConsoleOpen((p) => ({ ...p, copy: Boolean(v) })) }) : null,
            mounted.write ? h(WritingBoard, { t, ctx, root, refreshTick, onVaultMutated: () => setRefreshTick((tk) => tk + 1), hidden: tab !== 'write', consoleOpen: boardConsoleOpen.write, onSetConsoleOpen: (v) => setBoardConsoleOpen((p) => ({ ...p, write: Boolean(v) })) }) : null,
          ),
          h(ConfirmModal, { t }),
        )
      }

// ── 文案台图标（纯 SVG path，不依赖图标字体或外部资源）─────────────────
//

      // 图标：纯 SVG path，不依赖图标字体或外部资源
      const CB_ICONS = {
        search: ['M10.5 3.5a7 7 0 1 0 .01 14.01A7 7 0 0 0 10.5 3.5Z', 'm20 20-4.2-4.2'],
        doc: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z', 'M14 3v5h5'],
        bold: ['M7 5h6a4 4 0 0 1 0 8H7Z', 'M7 13h7a4 4 0 0 1 0 8H7Z'],
        list: ['M9 6h11M9 12h11M9 18h11', 'M4 6h.01M4 12h.01M4 18h.01'],
        quote: ['M9 7H5v5h4v5H5', 'M19 7h-4v5h4v5h-4'],
        image: ['M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'm5 18 5-5 4 4 2-2 3 3'],
        sparkle: ['M12 3v5M12 16v5M4.5 12h5M14.5 12h5', 'm7 7 2.5 2.5M14.5 14.5 17 17M17 7l-2.5 2.5M9.5 14.5 7 17'],
        checkCircle: ['M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0', 'm8 12.5 2.6 2.6L16 9.5'],
        arrowUp: ['M12 19V5M6 11l6-6 6 6'],
        /* 助手栏收起/展开箭头（2026-11-18 补：原来缺这两个 key，按钮渲染成空白）*/
        chevronRight: ['m9 6 6 6-6 6'],
        chevronLeft: ['m15 6-6 6 6 6'],
      }

      function CbIcon(props) {
        let cls = props.small ? 'cb-ic cb-ic-sm' : 'cb-ic'
        if (typeof props.className === 'string' && props.className !== '') cls += ' ' + props.className
        return h(
          'svg',
          { className: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
          (CB_ICONS[props.name] || []).map((d, index) => h('path', { key: index, d })),
        )
      }

      /**
       * 助手区的会话接口。**不含 hook**，纯动作集合 —— 这样它能被单独测，组件只负责接线。
       *
       * 三条约定：
       *   · 库根 = 工作台区域 = 会话的 cwd，所以「一个工作台 = 一个会话」
       *   · 绑定表存在 Host 侧（/studio-binding），刷新页面不会忘
       *   · 只在真要发消息时才建会话，光看着不点不会凭空多出一堆空会话
       */
      /**
       * 构造发给助手的正文片段（2026-11-27 规则）：
       *   · 正文 <= 500 字：直接附带完整正文
       *   · 正文 > 500 字：仅附带不超过 200 字的选区或光标/末尾片段
       */
      function buildContextExcerpt(text, selection, caret) {
        const source = typeof text === 'string' ? text : ''
        if (source.trim() === '') return { excerpt: '', excerptMode: 'empty' }
        if (source.length <= 500) return { excerpt: source, excerptMode: 'full' }
        if (selection && typeof selection.start === 'number' && typeof selection.end === 'number' && selection.end > selection.start) {
          return { excerpt: source.slice(selection.start, selection.end).slice(0, 200), excerptMode: 'selection' }
        }
        if (typeof caret === 'number' && caret >= 0 && caret <= source.length) {
          const from = Math.max(0, caret - 150)
          const to = Math.min(source.length, from + 200)
          return { excerpt: source.slice(from, to), excerptMode: 'cursor' }
        }
        return { excerpt: source.slice(-200), excerptMode: 'tail' }
      }

      function assistantApi(ctx) {
        const sessionsOf = () => {
          try {
            return typeof ctx.get === 'function' ? ctx.get('sessions') : undefined
          } catch {
            return undefined
          }
        }
        const workspaceOf = () => {
          try {
            return typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined
          } catch {
            return undefined
          }
        }
        /** 工作区服务：把库根注册成 DSH 工作区，会话才有归属（打开时不必再选）。 */
        const workspacesOf = () => {
          try {
            return typeof ctx.get === 'function' ? ctx.get('workspaces') : undefined
          } catch {
            return undefined
          }
        }

        /** 缓存「工作区 + 预设」的解析结果：同一个库根只解析一次。 */
        const scopeCache = { root: '', board: '', workspaceId: '', preset: null }

        /**
         * 绑定键可能带板块后缀（root::copy / root::write），
         * 但真正建会话时 DSH 要的是**真实目录**，后缀必须剥掉。
         * 会话隔离靠绑定键区分，不靠假路径。
         */


        /**
         * 解析工作台会话该落在哪个工作区、用哪个预设。
         *
         * 大王的要求是「打开会话默认就是工作台那个工作区，不该再选」——
         * 所以建会话前先把库根注册成工作区（Host 侧幂等，同目录反复调只返回同一个），
         * 再把预设一起带上。两样都有了，DSH 打开这个会话就不会停在「选工作区 / 选模式」那页。
         */
        const resolveScope = async (root, board) => {
          if (scopeCache.root === root && scopeCache.board === (typeof board === 'string' ? board : '')) {
            return { workspaceId: scopeCache.workspaceId, preset: scopeCache.preset }
          }
          let workspaceId = ''
          let preset = null
          const workspaces = workspacesOf()
          if (workspaces && typeof workspaces.create === 'function') {
            try {
              const view = await workspaces.create({ path: root })
              if (view && typeof view.workspaceId === 'string') workspaceId = view.workspaceId
            } catch {
              /* 注册失败就退回按 cwd 建会话 */
            }
          }
          try {
            /*
             * 带上板块，让 Host 返回对应预设（2026-11-18）：
             *   文案台 → copy-assistant，写作台 → write-assistant
             */
            const b = typeof board === 'string' ? board : ''
            const qs = b === '' ? '' : '?board=' + encodeURIComponent(b)
            const data = await vaultApiGet('/studio-preset' + qs)
            if (data && typeof data.preset === 'string' && data.preset !== '') preset = data.preset
          } catch {
            /* 拿不到预设就当没有 */
          }
          scopeCache.root = root
          scopeCache.board = typeof board === 'string' ? board : ''
          scopeCache.workspaceId = workspaceId
          scopeCache.preset = preset
          return { workspaceId, preset }
        }

        /** 建一个工作台会话：优先按工作区 + 预设建，缺哪样退哪样。 */
        /**
         * 建一个工作台会话（2026-11-18 重写）。
         *
         * 客户端没有 sessions.create()，所以交给 Host：
         * Host 用 ctx.agents.create() 建真 Agent + 真会话，
         * 这样会话会出现在 DSH 会话面板里（大王要的效果）。
         *
         * root 传真实目录；key 用于 Host 侧按「库根 + 板块」持有 handle。
         */
        /**
         * 建一个工作台会话（2026-11-18 用 sessionController）。
         *
         * Host 侧调 ctx.sessionController.create() —— 建的是 DSH 持久化会话，
         * 天然出现在会话面板，重启后还在（R5 / R10）。
         */
        const createWorkbenchSession = async (root, board, title) => {
          if (typeof root !== 'string' || root.trim() === '') throw new Error('no-workspace')
          const scope = await resolveScope(root, board)
          const data = await vaultApiPost('/studio-session-open', {
            root,
            preset: scope.preset !== null ? scope.preset : '',
            ...(typeof title === 'string' && title.trim() !== '' ? { title: title.trim() } : {}),
          })
          if (!data || typeof data.sessionId !== 'string' || data.sessionId === '') {
            throw new Error('session-create-failed')
          }
          return data.sessionId
        }

        /** 模型选择服务：与 DSH 主对话（/model 弹窗、输入框旁的模型座位）共用同一份 per-session 状态。 */
        const modelsOf = () => {
          try {
            return typeof ctx.get === 'function' ? ctx.get('modelDirectories') : undefined
          } catch {
            return undefined
          }
        }
/** 这个会话的模型目录（拿不到就返回 undefined，界面上退化成不显示模型按钮）。 */
        const modelDirectoryFor = (sessionId) => {
          const service = modelsOf()
          if (!service || typeof service.directoryFor !== 'function') return undefined
          try {
            return service.directoryFor(sessionId)
          } catch {
            return undefined
          }
        }
        /**
         * 这个会话 id 还能不能用。
         *
         * 客户端拿不到 service.list，所以这里只做「形状检查」；
         * 真正失效（被删/被 dispose）由 Host 的 send/open 路由抛出 no-live-agent，
         * 上层收到后会重建 —— 不在这里瞎猜。
         */
        const sessionUsable = (service, id) => typeof id === 'string' && id !== ''
        return {
          sessions: sessionsOf,
          createSession: createWorkbenchSession,
          modelDirectory: modelDirectoryFor,
          hasModelService: () => !!modelsOf(),
          /** 全局模型列表（2026-11-18 新增）。
           *
           * R7「先选模型再发第一句」的正解：不需要先有会话。
           * Host 侧调 sessionController.modelCatalog()。
           */
          /**
           * 激活会话（2026-11-18 关键）。
           *
           * 照抄 ds-bot：发消息前先让 Host 做 resolveAgent，把 Agent 拉起来。
           * 不激活的话 Agent 发完一轮就休眠，用户得去会话页点一下才能再对话。
           */
          warmSession: async (id) => {
            if (typeof id !== 'string' || id === '') return { activated: false }
            try {
              return await vaultApiPost('/studio-session-warm', { sessionId: id })
            } catch {
              /* 激活失败不阻断，发送时还会再试 */
              return { activated: false }
            }
          },
          /** 读会话当前模型（面板显示用） */
          currentModel: async (id) => {
            if (typeof id !== 'string' || id === '') return { provider: '', model: '' }
            try {
              const data = await vaultApiGet('/studio-session-current-model?session=' + encodeURIComponent(id))
              return {
                provider: data && typeof data.provider === 'string' ? data.provider : '',
                model: data && typeof data.model === 'string' ? data.model : '',
              }
            } catch {
              return { provider: '', model: '' }
            }
          },
          modelCatalog: async () => {
            const data = await vaultApiGet('/studio-model-catalog')
            return {
              default: data && data.default ? data.default : undefined,
              groups: Array.isArray(data && data.groups) ? data.groups : [],
            }
          },
          /** 会话状态：running */
          sessionState: async (id) => {
            if (typeof id !== 'string' || id === '') return { running: false, active: false }
            try {
              const data = await vaultApiGet('/studio-session-state?session=' + encodeURIComponent(id))
              return { running: !!(data && data.running), active: !!(data && data.active) }
            } catch {
              return { running: false, active: false }
            }
          },
          /** 选模型（会话级） */
          selectModel: async (id, provider, model) => {
            if (typeof id !== 'string' || id === '') throw new Error('no-session')
            await vaultApiPost('/studio-session-model', { sessionId: id, provider, model })
            return true
          },
          /**
           * 能不能建会话。
           *
           * ⚠️ 2026-11-18 修正：原来查客户端 sessions 服务的 create()，
           * 但客户端那一面**根本没有 create**（只有 retain/scope/binding/fork），
           * 所以这个判断恒为 false，一律报「当前环境没有会话服务」。
           *
           * 现在会话由 Host 用官方 Agent API 建（ctx.agents.create），
           * 客户端只要能访问 Host 路由就行 —— 交给调用时的实际请求去验证，
           * 这里恒返回 true，避免前置阻塞。
           */
          hasSessionService: () => true,
          /** 读这个库根绑到哪个会话。读不到就是空串（当作未绑定）。 */
          loadBinding: async (root) => {
            if (typeof root !== 'string' || root.trim() === '') return ''
            try {
              const data = await vaultApiGet('/studio-binding?root=' + encodeURIComponent(root))
              return data && typeof data.sessionId === 'string' ? data.sessionId : ''
            } catch {
              return ''
            }
          },
          loadBindingInfo: async (root) => {
            if (typeof root !== 'string' || root.trim() === '') return { sessionId: '', history: [] }
            try {
              const data = await vaultApiGet('/studio-binding?root=' + encodeURIComponent(root))
              return {
                sessionId: data && typeof data.sessionId === 'string' ? data.sessionId : '',
                history: data && Array.isArray(data.history) ? data.history : [],
              }
            } catch {
              return { sessionId: '', history: [] }
            }
          },
          /** 写绑定。失败不抛给界面 —— 绑定丢了顶多下次重建，不该挡住发消息。 */
          saveBinding: async (root, sessionId, title) => {
            try {
              await vaultApiPost('/studio-binding', {
                root,
                sessionId,
                ...(typeof title === 'string' && title.trim() !== '' ? { title: title.trim() } : {}),
              })
            } catch {
              /* 忽略：下次会重建 */
            }
          },
          /**
           * 拿到可用会话：已有绑定且还在列表里就复用，否则按 cwd=库根 新建。
           *
           * 模型选择是 per-session 的，所以点模型按钮时也需要先有一个会话。
           */
          ensureSession: async (root, title) => {
            if (typeof root !== 'string' || root.trim() === '') throw new Error('no-workspace')
            /* 建会话要用板块工作区目录（工作台/文案 或 工作台/写作），绑定键仍用原值 */
            const realRoot = boardDirOf(root)
            const existing = await (async () => {
              try {
                const data = await vaultApiGet('/studio-binding?root=' + encodeURIComponent(root))
                return data && typeof data.sessionId === 'string' ? data.sessionId : ''
              } catch {
                return ''
              }
            })()

            /*
             * 预设校验（2026-11-18）：
             * 旧会话可能是预设修复前建的（standard），
             * 光看「会话还在」就复用会让文案台一直用错预设。
             * 这里比对它实际用的预设与本板块期望的预设，不一致就重建。
             */
            if (typeof existing === 'string' && existing !== '') {
              const board = boardOf(root)
              let wanted = ''
              if (board !== '') {
                try {
                  const data = await vaultApiGet('/studio-preset?board=' + encodeURIComponent(board))
                  if (data && typeof data.preset === 'string') wanted = data.preset
                } catch {
                  /* 拿不到期望值就不校验，宁可复用也别乱重建 */
                }
              }
              if (wanted === '') return existing
              let actual = ''
              try {
                const got = await vaultApiGet('/session-preset?session=' + encodeURIComponent(existing))
                if (got && typeof got.preset === 'string') actual = got.preset
              } catch {
                /* 读不到实际预设 → 不校验，复用 */
              }
              if (actual === '' || actual === wanted) return existing
              /* 预设不符：重建（旧会话保留在 DSH 会话列表里，不删） */
              console.info('[dsh-doclib] 会话预设不符，重建：' + actual + ' -> ' + wanted)
              return await createWorkbenchSession(realRoot, board, title)
            }
            return await createWorkbenchSession(realRoot, boardOf(root), title)
          },

          /**
           * 真发一条消息进那个会话。
           *
           * 为什么先查一遍列表：绑定可能指向已被删掉的会话，直接 send 会报错；
           * 这里顺手校正，用户不会看到一个永远发不出去的输入框。
           */
          /**
           * 发一条消息（2026-11-18 重写：交给 Host 的 agent.followup）。
           *
           * 客户端 sessions 服务没有 create()，scope(id) 又只能借用已 retained 的，
           * 所以消息发送必须在 Host 侧做 —— 那边的 handle.agent.followup() 才是正路。
           */
          /** 发一条消息（Host 侧 sessionController.prompt），附带板块与当前上下文。 */
          sendText: async (root, currentId, text, extra) => {
            if (typeof root !== 'string' || root.trim() === '') throw new Error('no-workspace')
            const board = extra && typeof extra.board === 'string' ? extra.board : boardOf(root)
            const realRoot = joinBoardDir(unscope(root), board)
            const context = extra && extra.context ? extra.context : null
            let id = currentId
            if (!(typeof id === 'string' && id !== '')) {
              id = await createWorkbenchSession(realRoot, board)
            }
            try {
              await vaultApiPost('/studio-session-send', { sessionId: id, text, board, context })
            } catch (err) {
              /* 会话失效：重建一次再发 */
              if (messageOf(err).indexOf('session/not-found') >= 0) {
                id = await createWorkbenchSession(realRoot, board)
                await vaultApiPost('/studio-session-send', { sessionId: id, text, board, context })
              } else {
                throw err
              }
            }
            return id
          },
          /**
           * 发一条消息并等这一轮的回复正文。
           *
           * 为什么不直接用 sendText：conversation.send 只负责「塞进会话」，
           * 回复留在会话历史里、插件拿不到。这里补上后半截 ——
           *   ① 先问 Host 要当前最后 seq（分界）
           *   ② 发消息
           *   ③ 让 Host 轮询会话日志，等 turn/end 后取这一轮的正文
           *
           * 返回 { id, text, empty }：text 为空表示助手这一轮没写出文字（被中断 / 只调了工具），
           * 由调用方决定怎么提示，不编假结果。
           */
          /**
           * 发一条消息并等这一轮回复正文（2026-11-18）。
           *
           * 分工：发 -> /studio-session-send，等 -> /studio-session-await。
           * 后者内部用 sessionController.wait()，比轮询会话日志可靠。
           */
          askOnce: async (root, currentId, text) => {
            if (typeof root !== 'string' || root.trim() === '') throw new Error('no-workspace')
            const realRoot = boardDirOf(root)
            let id = currentId
            if (!(typeof id === 'string' && id !== '')) {
              id = await createWorkbenchSession(realRoot, boardOf(root))
            }
            /* ① 先取分界 seq，之后新增的才算这一轮的 */
            let afterSeq
            try {
              const tail = await vaultApiGet('/ai-tail?session=' + encodeURIComponent(id))
              if (tail && typeof tail.seq === 'number') afterSeq = tail.seq
            } catch {
              /* 拿不到就整段算新 */
            }
            /* ② 发 */
            await vaultApiPost('/studio-session-send', { sessionId: id, text })
            /* ③ 等回复 */
            const got = await vaultApiPost('/studio-session-await', {
              sessionId: id,
              timeoutMs: 120000,
              ...(afterSeq !== undefined ? { afterSeq } : {}),
            })
            return { id, text: got && typeof got.text === 'string' ? got.text : '', empty: !got || got.empty === true }
          },

          /** 跳到那个会话看完整对话（工作台里渲染不了对话流，这是唯一正路）。 */
          /**
           * 打开那个会话（在会话页里看完整对话）。
           *
           * 不再自己 retain：SessionReferenceSource 是固定联合类型，插件塞自定义值不安全；
           * uiWorkspace.openSession 内部走的是同一套导航（replaceMain + reveal）。
           * 「打开时不跳新手页」靠的是建会话时已经带上工作区 + 预设，不是靠这里。
           */
          openSession: (sessionId) => {
            const service = workspaceOf()
            if (!service || typeof service.openSession !== 'function') return false
            try {
              service.openSession(sessionId)
              return true
            } catch {
              return false
            }
          },
          /** 中断当前正在运行的会话。 */
          abortSession: async (id) => {
            if (typeof id !== 'string' || id === '') return { ok: false }
            return await vaultApiPost('/studio-session-abort', { sessionId: id })
          },
          /** 解绑：下次再发会新建一个会话。 */
          unbind: async (root) => {
            try {
              await vaultApiPost('/studio-binding', { root, sessionId: '' })
            } catch {
              /* 忽略 */
            }
          },
        }
      }

      /**
       * 右栏助手：任务进度卡 + 会话状态 + 真输入框。
       *
       * 文案台与写作台共用这一个组件 —— 两个板块本来就只差文案和任务数据。
       */
      /*
     * 章节目录（2026-11-24 大王定案方案 B）：右栏上下分区 —— 上面目录、下面助手。
     *
     * 文案区和写作区原来右侧整条都是助手，没法放目录；方案 B 的做法是不再新增
     * 一条竖栏，而是把助手这一栏切成上下两块：上半区放目录（本组件），下半区
     * 还是原来的会话区 + 聊天记录 + 输入框。两块都用 flex:1 各占一半高度、
     * 各自滚动，窄栏里也不会互相挤死。
     *
     * 数据由板块自己算好传进来，这里只管画：
     *   items     [{ id, label, level, meta }] 或分组标题 { kind: 'vol', label }
     *   activeId  当前高亮项（文案区=大纲 id，写作区=ch.file）
     *   onPick    点某项要干什么（文案区滚动、写作区打开那一章）
     */
    function BoardOutline(props) {
      const t = props.t
      const items = Array.isArray(props.items) ? props.items : []
      const count = items.filter((item) => item.kind !== 'vol').length
      /*
       * 单段收起（2026-11-25 大王要求）：目录这一块可以自己往上收掉，
       * 只留标题行；助手那块不动、自动占满剩下的高度。
       * folded 由 BoardAssistant 保存（它才拿得到 flex 排布）。
       */
      const folded = props.folded === true
      const customStyle = !folded && count > 0 && typeof props.height === 'number'
        ? { flex: '0 0 ' + props.height + 'px', height: props.height + 'px' }
        : undefined
      return h('div', {
        className: 'cb-outline',
        'data-collapsed': folded ? 'true' : 'false',
        'data-empty': count === 0 ? 'true' : 'false',
        style: customStyle,
      },
        h('div', { className: 'cb-outline-h' },
          /*
           * 收起侧边栏按钮放在这一行最左（2026-11-25 大王要求：靠近阅读区那一侧）。
           * 由 BoardAssistant 造好传进来 —— 板块自己拿不到 setCollapsed。
           */
          props.fold !== undefined && props.fold !== null ? props.fold : null,
          h('span', { className: 'cb-outline-k' }, t(props.titleKey)),
          count > 0 ? h('span', { className: 'cb-outline-n' }, String(count)) : null,
          /* 单段收起按钮：靠行尾，和标题行内的另外一颗（侧边栏）分开 */
          h('button', {
            type: 'button',
            className: 'cb-fold cb-outline-toggle',
            title: folded ? t('tocExpand') : t('tocCollapse'),
            'aria-label': folded ? t('tocExpand') : t('tocCollapse'),
            'aria-expanded': folded ? 'false' : 'true',
            onClick: () => props.onToggle(),
          }, h(BoardIcon, { name: folded ? 'chevronDown' : 'chevronUp', className: 'wb-ic' })),
        ),
        folded
          ? null
          : count === 0
          ? h('div', { className: 'cb-outline-empty' }, t(props.emptyKey))
          : h('div', { className: 'cb-outline-body' },
            items.map((item, index) => item.kind === 'vol'
              ? h('div', { key: 'v' + index, className: 'cb-outline-vol' }, item.label)
              : h('button', {
                key: 'i' + index,
                type: 'button',
                className: 'cb-outline-item',
                'data-level': String(item.level || 1),
                'data-active': props.activeId !== '' && item.id === props.activeId ? 'true' : 'false',
                style: { paddingLeft: (8 + (((item.level || 1) - 1) * 11)) + 'px' },
                title: item.label,
                onClick: () => props.onPick(item),
              },
              h('span', { className: 'cb-outline-t' }, item.label),
              item.meta ? h('span', { className: 'cb-outline-m' }, item.meta) : null)),
          ),
      )
    }

    /**
     * 通用板块控制台（素材区 / 文案区 / 写作区共用）：
     *   · 顶栏：创作控制台 | AGENT配置 | （写作区可选项目下拉） | 助手状态
     *   · 总览：Agent 网络 + 创作流程（含切回编辑按钮） + 跨 Agent 协作事件
     *   · AGENT配置：左栏 Agent 列表 + 右栏基础信息/预设提示词/挂载技能（含内容预览）/主控工具
     */
    function BoardConsole(props) {
      const boardKey = props.boardKey || 'write'
      const boardTitle = props.boardTitle || '创作控制台'
      const backLabel = props.backLabel || '切回正文'
      const showProjects = props.showProjects === true
      const projects = Array.isArray(props.projects) ? props.projects : []
      const activeProject = typeof props.activeProject === 'string' ? props.activeProject : ''
      const projectLabel = props.projectLabel || ''
      const steps = Array.isArray(props.steps) ? props.steps : []
      const assistantStatus = props.assistantStatus || { sessionId: '', busy: false, running: false, pendingInfo: null }
      const subagentData = props.subagentData || { lead: { active: false, phase: 'idle', toolName: '' }, agents: [], events: [] }
      const [view, setView] = useState('overview')
      const [eventFilter, setEventFilter] = useState('all')
      const [eventsExpanded, setEventsExpanded] = useState(false)
      const [expertsData, setExpertsData] = useState({ experts: [], availableSkills: [], globalSkills: [], availableTools: [], restartPending: false })
      const [diskSkills, setDiskSkills] = useState([])
      const [diskSkillsLoading, setDiskSkillsLoading] = useState(false)
      const [diskPreview, setDiskPreview] = useState(null)
      const [activeRouteSrc, setActiveRouteSrc] = useState('')
      const [hoverSkillName, setHoverSkillName] = useState('')
      const [selectedSkillName, setSelectedSkillName] = useState('')
      const skillCanvasRef = useRef(null)
      const skillNodeRefs = useRef({})
      const prevSkillLinesJsonRef = useRef('')
      const [skillLines, setSkillLines] = useState([])
      const loadDiskSkills = async () => {
        setDiskSkillsLoading(true)
        try {
          const res = await vaultApiGet('/studio-board-skills?board=' + encodeURIComponent(boardKey))
          setDiskSkills(res && Array.isArray(res.skills) ? res.skills : [])
        } catch {
          setDiskSkills([])
        } finally {
          setDiskSkillsLoading(false)
        }
      }
      const doDeleteDiskSkill = async (sk) => {
        if (!sk) return
        const ok = await confirmDialog('确定将本区技能「' + sk.name + '」移入回收站吗？\n路径：' + sk.relDir + '\n（只影响当前板块，移入后将自动从本区 Agent 挂载清单移除，可在回收站还原）', { danger: true })
        if (!ok) return
        try {
          await vaultApiPost('/studio-board-skill-delete', { board: boardKey, scope: sk.scope, dirName: sk.dirName })
          if (diskPreview && diskPreview.relDir === sk.relDir) setDiskPreview(null)
          setActiveRouteSrc((prev) => (prev === sk.name ? '' : prev))
          setHoverSkillName((prev) => (prev === sk.name ? '' : prev))
          setSelectedSkillName((prev) => (prev === sk.name ? '' : prev))
          await Promise.all([loadDiskSkills(), loadExperts()])
          if (typeof props.flash === 'function') props.flash('已将本区技能「' + sk.name + '」移入回收站')
        } catch (err) {
          if (typeof props.flash === 'function') props.flash('删除失败：' + messageOf(err))
        }
      }
      const [activeExpertId, setActiveExpertId] = useState('lead')
      const [expertDraft, setExpertDraft] = useState(null)
      const [expertSaving, setExpertSaving] = useState(false)
      const [previewSkill, setPreviewSkill] = useState(null)
      const [globalOpen, setGlobalOpen] = useState(false)
      const [globalQuery, setGlobalQuery] = useState('')
      const [globalPreview, setGlobalPreview] = useState(null)
      const [globalBusy, setGlobalBusy] = useState(false)
      const netCanvasRef = useRef(null)
      const leadNodeRef = useRef(null)
      const subNodeRefs = useRef({})
      const prevNetLinesJsonRef = useRef('')
      const [netLines, setNetLines] = useState([])

      const loadExperts = async (preferId) => {
        try {
          const res = await vaultApiGet('/studio-experts?board=' + encodeURIComponent(boardKey))
          if (!res || !Array.isArray(res.experts)) return
          setExpertsData({
            experts: res.experts,
            availableSkills: Array.isArray(res.availableSkills) ? res.availableSkills : [],
            globalSkills: Array.isArray(res.globalSkills) ? res.globalSkills : [],
            availableTools: Array.isArray(res.availableTools) ? res.availableTools : [],
            restartPending: res.restartPending === true,
          })
          const targetId = preferId || activeExpertId || 'lead'
          const found = res.experts.find((e) => e.id === targetId) || res.experts[0] || null
          if (found) {
            setActiveExpertId(found.id)
            setExpertDraft({
              ...found,
              skills: Array.isArray(found.skills) ? [...found.skills] : [],
              tools: Array.isArray(found.tools) ? [...found.tools] : [],
              isNew: false,
            })
          }
        } catch {}
      }

      useEffect(() => {
        setActiveRouteSrc('')
        setHoverSkillName('')
        void loadExperts()
      }, [boardKey])

      const leadExpert = (expertsData.experts || []).find((e) => e && e.kind === 'lead')
      const subExperts = (expertsData.experts || []).filter((e) => e && e.kind !== 'lead')
      const liveByName = Object.fromEntries((subagentData.agents || []).map((a) => [a.name, a]))
      const matchedLiveNames = new Set()
      const roster = subExperts.map((e) => {
        const live = liveByName[e.id] || liveByName[e.name]
        if (live) matchedLiveNames.add(live.name)
        return {
          id: e.id, label: e.name, role: e.role || e.id, status: live ? live.status : 'unstarted',
          created: Boolean(live), communicating: Boolean(live && live.communicating), commKind: live ? (live.commKind || '') : '',
          reportedInActiveTurn: Boolean(live && live.reportedInActiveTurn), lastSummary: live ? (live.lastSummary || '') : '',
        }
      })
      for (const live of (subagentData.agents || [])) {
        if (!live || !live.name || matchedLiveNames.has(live.name)) continue
        roster.push({
          id: live.name, label: live.name, role: '会话动态拉起的子智能体', status: live.status || 'done',
          created: true, communicating: Boolean(live.communicating), commKind: live.commKind || '',
          reportedInActiveTurn: Boolean(live.reportedInActiveTurn), lastSummary: live.lastSummary || '',
        })
      }
      const leadCreated = Boolean(assistantStatus.sessionId)
      const leadRunning = Boolean(assistantStatus.busy || assistantStatus.running || (subagentData.lead && subagentData.lead.active))
      const leadActivated = Boolean(leadRunning || assistantStatus.activated || (subagentData.lead && subagentData.lead.activated))
      const runningCount = (leadRunning ? 1 : 0) + roster.filter((r) => r.status === 'running').length
      const activeCount = (leadActivated ? 1 : 0) + roster.filter((r) => r.status !== 'unstarted').length
      const commTargets = roster.filter((r) => r.communicating || r.reportedInActiveTurn)
      const statusTextOf = (ag) => ag.status === 'running' ? '运行中' : ag.reportedInActiveTurn ? '刚回报' : (ag.status === 'done' || ag.status === 'idle') ? '已创建 · 空闲' : '未创建'
      const leadStatusText = !leadCreated ? '未创建' : leadRunning ? (assistantStatus.pendingInfo && assistantStatus.pendingInfo.toolName ? '调用 ' + assistantStatus.pendingInfo.toolName : '运行中') : leadActivated ? '已激活' : '未激活'
      const netSig = view + '|' + (leadCreated ? 1 : 0) + '|' + (leadActivated ? 1 : 0) + '|' + (leadRunning ? 1 : 0) + '|' + roster.map((r) => r.id + ':' + r.status + ':' + (r.communicating ? 1 : 0) + ':' + (r.reportedInActiveTurn ? 1 : 0)).join(',')
      useLayoutEffect(() => {
        if (view !== 'overview') { if (prevNetLinesJsonRef.current !== '[]') { prevNetLinesJsonRef.current = '[]'; setNetLines([]) } return undefined }
        const measure = () => {
          const canvas = netCanvasRef.current; const leadEl = leadNodeRef.current
          if (!canvas || !leadEl || typeof canvas.getBoundingClientRect !== 'function') return
          const cRect = canvas.getBoundingClientRect(); const lRect = leadEl.getBoundingClientRect()
          if (cRect.width === 0 || lRect.width === 0) return
          const x1 = lRect.left - cRect.left + lRect.width / 2; const y1 = lRect.bottom - cRect.top
          const next = []
          for (const ag of roster) {
            const subEl = subNodeRefs.current[ag.id]
            if (!subEl || typeof subEl.getBoundingClientRect !== 'function') continue
            const sRect = subEl.getBoundingClientRect(); if (sRect.width === 0) continue
            const x2 = sRect.left - cRect.left + sRect.width / 2; const y2 = sRect.top - cRect.top; const midY = y1 + (y2 - y1) * 0.5
            const d = 'M ' + Math.round(x1) + ' ' + Math.round(y1) + ' C ' + Math.round(x1) + ' ' + Math.round(midY) + ', ' + Math.round(x2) + ' ' + Math.round(midY) + ', ' + Math.round(x2) + ' ' + Math.round(y2)
            next.push({ id: ag.id, d, x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), mx: Math.round((x1 + x2) / 2), my: Math.round(midY), active: ag.communicating === true || ag.reportedInActiveTurn === true, commKind: ag.commKind || (ag.reportedInActiveTurn ? 'report' : ''), created: ag.status !== 'unstarted' })
          }
          const json = JSON.stringify(next)
          if (json !== prevNetLinesJsonRef.current) { prevNetLinesJsonRef.current = json; setNetLines(next) }
        }
        measure()
        let ro; if (typeof ResizeObserver === 'function' && netCanvasRef.current) { ro = new ResizeObserver(measure); ro.observe(netCanvasRef.current) }
        window.addEventListener('resize', measure)
        return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', measure) }
      }, [netSig])
      const skillGraph = useMemo(() => {
        const list = Array.isArray(diskSkills) ? diskSkills : []
        const byName = new Map(list.map((sk) => [sk.name, sk]))
        const routers = list
          .filter((sk) => Array.isArray(sk.routedSkills) && sk.routedSkills.length > 0)
          .slice()
          .sort((a, b) => (a.scope === 'lead' ? 0 : 1) - (b.scope === 'lead' ? 0 : 1))
        const routerColorMap = new Map()
        routers.forEach((sk, idx) => routerColorMap.set(sk.name, idx % 6))
        const edges = []
        const incomingMap = new Map()
        for (const src of routers) {
          const colorIdx = routerColorMap.get(src.name)
          for (const dst of src.routedSkills) {
            if (!dst || !byName.has(dst.name)) continue
            edges.push({ key: src.name + '->' + dst.name, from: src.name, to: dst.name, colorIdx })
            if (!incomingMap.has(dst.name)) incomingMap.set(dst.name, [])
            incomingMap.get(dst.name).push(src.name)
          }
        }
        const tier0 = list.filter((sk) => sk.scope === 'lead')
        const nonLead = list.filter((sk) => sk.scope !== 'lead')
        const tier2Set = new Set()
        for (const sk of nonLead) {
          const inc = incomingMap.get(sk.name) || []
          const fromLead = inc.some((n) => byName.get(n) && byName.get(n).scope === 'lead')
          const fromSub = inc.some((n) => byName.get(n) && byName.get(n).scope !== 'lead')
          if (fromSub && !fromLead) tier2Set.add(sk.name)
        }
        const tier1 = nonLead.filter((sk) => !tier2Set.has(sk.name))
        const tier2 = nonLead.filter((sk) => tier2Set.has(sk.name))
        const tiers = []
        if (tier0.length > 0) tiers.push({ key: 'lead', title: tier0[0].group || '主控技能（预设注入）', items: tier0 })
        if (tier1.length > 0) tiers.push({ key: 'sub1', title: tier1[0].group || '子智能体技能', items: tier1 })
        if (tier2.length > 0) tiers.push({ key: 'sub2', title: '挂载专项 / 参考技能', items: tier2 })
        return { routers, routerColorMap, edges, tiers }
      }, [diskSkills])
      const skillNetSig = view + '|' + skillGraph.edges.map((e) => e.key).join(',') + '|' + (diskPreview ? diskPreview.relDir : '')
      useLayoutEffect(() => {
        if (view !== 'skills' || skillGraph.edges.length === 0) {
          if (prevSkillLinesJsonRef.current !== '[]') { prevSkillLinesJsonRef.current = '[]'; setSkillLines([]) }
          return undefined
        }
        const measure = () => {
          const canvas = skillCanvasRef.current
          if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return
          const cRect = canvas.getBoundingClientRect()
          if (cRect.width === 0) return
          const rectOf = (name) => {
            const el = skillNodeRefs.current[name]
            if (!el || typeof el.getBoundingClientRect !== 'function') return null
            const r = el.getBoundingClientRect()
            return r.width > 0 ? r : null
          }
          const valid = []
          for (const e of skillGraph.edges) {
            const sr = rectOf(e.from)
            const tr = rectOf(e.to)
            if (!sr || !tr) continue
            valid.push({ ...e, sr, tr, scx: sr.left + sr.width / 2, tcx: tr.left + tr.width / 2 })
          }
          const byFrom = new Map()
          const byTo = new Map()
          for (const v of valid) {
            if (!byFrom.has(v.from)) byFrom.set(v.from, [])
            byFrom.get(v.from).push(v)
            if (!byTo.has(v.to)) byTo.set(v.to, [])
            byTo.get(v.to).push(v)
          }
          for (const arr of byFrom.values()) arr.sort((a, b) => a.tcx - b.tcx)
          for (const arr of byTo.values()) arr.sort((a, b) => a.scx - b.scx)
          const spreadX = (rect, idx, total, pad) => {
            if (total <= 1) return rect.left - cRect.left + rect.width / 2
            const ratio = pad + ((1 - pad * 2) * idx) / (total - 1)
            return rect.left - cRect.left + rect.width * ratio
          }
          const next = []
          for (const v of valid) {
            const outArr = byFrom.get(v.from)
            const inArr = byTo.get(v.to)
            const x1 = Math.round(spreadX(v.sr, outArr.indexOf(v), outArr.length, 0.2))
            const x2 = Math.round(spreadX(v.tr, inArr.indexOf(v), inArr.length, 0.26))
            let y1, d, arrow
            if (v.tr.top >= v.sr.bottom - 4) {
              y1 = Math.round(v.sr.bottom - cRect.top)
              const tipY = Math.round(v.tr.top - cRect.top)
              const y2 = tipY - 6
              const midY = Math.round(y1 + (y2 - y1) * 0.5)
              d = 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + midY + ', ' + x2 + ' ' + midY + ', ' + x2 + ' ' + y2
              arrow = (x2 - 4) + ',' + (tipY - 7) + ' ' + (x2 + 4) + ',' + (tipY - 7) + ' ' + x2 + ',' + tipY
            } else if (v.sr.top >= v.tr.bottom - 4) {
              y1 = Math.round(v.sr.top - cRect.top)
              const tipY = Math.round(v.tr.bottom - cRect.top)
              const y2 = tipY + 6
              const midY = Math.round(y1 + (y2 - y1) * 0.5)
              d = 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + midY + ', ' + x2 + ' ' + midY + ', ' + x2 + ' ' + y2
              arrow = (x2 - 4) + ',' + (tipY + 7) + ' ' + (x2 + 4) + ',' + (tipY + 7) + ' ' + x2 + ',' + tipY
            } else {
              y1 = Math.round(v.sr.top - cRect.top)
              const tipY = Math.round(v.tr.top - cRect.top)
              const y2 = tipY - 6
              const archY = Math.round(Math.min(y1, tipY) - 26)
              d = 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + archY + ', ' + x2 + ' ' + archY + ', ' + x2 + ' ' + y2
              arrow = (x2 - 4) + ',' + (tipY - 7) + ' ' + (x2 + 4) + ',' + (tipY - 7) + ' ' + x2 + ',' + tipY
            }
            next.push({ key: v.key, from: v.from, to: v.to, colorIdx: v.colorIdx, x1, y1, d, arrow })
          }
          const json = JSON.stringify(next)
          if (json !== prevSkillLinesJsonRef.current) { prevSkillLinesJsonRef.current = json; setSkillLines(next) }
        }
        measure()
        const rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : 0
        let ro
        if (typeof ResizeObserver === 'function' && skillCanvasRef.current) { ro = new ResizeObserver(measure); ro.observe(skillCanvasRef.current) }
        window.addEventListener('resize', measure)
        return () => { if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId); if (ro) ro.disconnect(); window.removeEventListener('resize', measure) }
      }, [skillNetSig])
      const allEvents = Array.isArray(subagentData.events) ? subagentData.events : []
      const filteredEvents = eventFilter === 'all' ? allEvents : allEvents.filter((ev) => ev.kind === eventFilter)

      const renderExpertsPanel = () => {
        const list = expertsData.experts || []
        const avail = expertsData.availableSkills || []
        const globalList = expertsData.globalSkills || []
        const availTools = expertsData.availableTools || []
        const cur = expertDraft || (list[0] ? {
          ...list[0],
          skills: Array.isArray(list[0].skills) ? [...list[0].skills] : [],
          tools: Array.isArray(list[0].tools) ? [...list[0].tools] : [],
          isNew: false,
        } : null)

        const selectExpert = (exp) => {
          setActiveExpertId(exp.id)
          setPreviewSkill(null)
          setExpertDraft({
            ...exp,
            skills: Array.isArray(exp.skills) ? [...exp.skills] : [],
            tools: Array.isArray(exp.tools) ? [...exp.tools] : [],
            isNew: false,
          })
        }
        const startNewExpert = () => {
          const newId = 'agent-' + boardKey + '-' + String(Date.now()).slice(-4)
          setActiveExpertId(newId)
          setPreviewSkill(null)
          setExpertDraft({
            id: newId,
            name: '新建 Agent',
            kind: 'subagent',
            builtin: false,
            role: '自定义专业子智能体',
            persona: '你是「新建 Agent」（' + newId + '），由当前板块主控派发唤醒，只向主控汇报、不直接写盘。\n请在这里写明你的角色定位、思考原则与回报格式。',
            skills: [],
            tools: [],
            isNew: true,
          })
        }
        const toggleSkill = async (skillName) => {
          if (!cur) return
          const has = (cur.skills || []).includes(skillName)
          const coreList = Array.isArray(cur.coreSkills) ? cur.coreSkills : []
          if (has && coreList.includes(skillName)) {
            const warnText = cur.kind === 'lead'
              ? '「' + skillName + '」是当前主控的核心调度技能。\n取消挂载后主控将失去调度与验收规程，流程可能乱套。确定仍要取消挂载吗？'
              : '「' + skillName + '」是该子智能体的核心角色技能。\n取消挂载后可能导致其丢失通讯协议或职责边界。确定仍要取消挂载吗？'
            const ok = await confirmDialog(warnText, { danger: true, confirmLabel: '仍要取消挂载', cancelLabel: '保留挂载' })
            if (!ok) return
          }
          const nextSkills = has
            ? cur.skills.filter((s) => s !== skillName)
            : [...(cur.skills || []), skillName]
          setExpertDraft({ ...cur, skills: nextSkills })
        }
        const doImportGlobal = async (gs) => {
          if (!gs || globalBusy) return
          setGlobalBusy(true)
          try {
            const res = await vaultApiPost('/studio-experts-import', { board: boardKey, skill: { name: gs.name, description: gs.description, path: gs.path, workshopGroup: gs.workshopGroup } })
            if (res && Array.isArray(res.experts)) {
              setExpertsData({
                experts: res.experts,
                availableSkills: Array.isArray(res.availableSkills) ? res.availableSkills : avail,
                globalSkills: Array.isArray(res.globalSkills) ? res.globalSkills : globalList,
                availableTools: Array.isArray(res.availableTools) ? res.availableTools : availTools,
                restartPending: res.restartPending === true,
              })
            }
            if (cur && !(cur.skills || []).includes(gs.name)) {
              setExpertDraft({ ...cur, skills: [...(cur.skills || []), gs.name] })
            }
            if (typeof props.flash === 'function') props.flash('已导入并勾选「' + gs.name + '」，点击「保存配置」生效')
          } catch (err) {
            if (typeof props.flash === 'function') props.flash('导入失败：' + messageOf(err))
          } finally {
            setGlobalBusy(false)
          }
        }
        const doUnimportGlobal = async (skillName) => {
          if (!skillName || globalBusy) return
          const ok = await confirmDialog('确定将全局技能「' + skillName + '」移出本区？\n（不会影响技能工坊中的原技能，仅从本区已导入列表移除）', { confirmLabel: '移出本区', cancelLabel: '取消' })
          if (!ok) return
          setGlobalBusy(true)
          try {
            const res = await vaultApiPost('/studio-experts-unimport', { board: boardKey, name: skillName })
            if (res && Array.isArray(res.experts)) {
              setExpertsData({
                experts: res.experts,
                availableSkills: Array.isArray(res.availableSkills) ? res.availableSkills : avail,
                globalSkills: Array.isArray(res.globalSkills) ? res.globalSkills : globalList,
                availableTools: Array.isArray(res.availableTools) ? res.availableTools : availTools,
                restartPending: res.restartPending === true,
              })
            }
            if (cur) {
              setExpertDraft({ ...cur, skills: (cur.skills || []).filter((n) => n !== skillName) })
            }
            if (previewSkill && previewSkill.name === skillName) setPreviewSkill(null)
            if (typeof props.flash === 'function') props.flash('已将「' + skillName + '」移出本区')
          } catch (err) {
            if (typeof props.flash === 'function') props.flash('移出失败：' + messageOf(err))
          } finally {
            setGlobalBusy(false)
          }
        }
        const toggleTool = (toolId) => {
          if (!cur) return
          const has = (cur.tools || []).includes(toolId)
          const nextTools = has
            ? cur.tools.filter((tId) => tId !== toolId)
            : [...(cur.tools || []), toolId]
          setExpertDraft({ ...cur, tools: nextTools })
        }
        const doSaveExpert = async () => {
          if (!cur || expertSaving) return
          const savedBefore = Array.isArray(expertsData.experts)
            ? expertsData.experts.find((e) => e.id === cur.id)
            : null
          const prevTools = Array.isArray(savedBefore && savedBefore.tools) ? savedBefore.tools : []
          const nextTools = Array.isArray(cur.tools) ? cur.tools : []
          const toolsChanged = cur.kind === 'lead' && (
            prevTools.length !== nextTools.length ||
            prevTools.some((t, i) => t !== nextTools[i])
          )
          const personaChanged = cur.kind === 'lead' && String(cur.persona || '') !== String((savedBefore && savedBefore.persona) || '')
          const needRestartNotice = toolsChanged || personaChanged
          setExpertSaving(true)
          try {
            const res = await vaultApiPost('/studio-experts', {
              board: boardKey,
              id: cur.id,
              name: cur.name,
              role: cur.role,
              persona: cur.persona || '',
              skills: cur.skills || [],
              tools: cur.kind === 'lead' ? (cur.tools || []) : undefined,
            })
            if (res && Array.isArray(res.experts)) {
              setExpertsData({
                experts: res.experts,
                availableSkills: Array.isArray(res.availableSkills) ? res.availableSkills : avail,
                globalSkills: Array.isArray(res.globalSkills) ? res.globalSkills : globalList,
                availableTools: Array.isArray(res.availableTools) ? res.availableTools : availTools,
                restartPending: res.restartPending === true,
              })
              const saved = res.expert || res.experts.find((e) => e.id === cur.id)
              if (saved) {
                setActiveExpertId(saved.id)
                setExpertDraft({
                  ...saved,
                  skills: Array.isArray(saved.skills) ? [...saved.skills] : [],
                  tools: Array.isArray(saved.tools) ? [...saved.tools] : [],
                  isNew: false,
                })
              }
            }
            if (typeof props.flash === 'function') {
              if (cur.kind === 'lead') {
                props.flash(needRestartNotice
                  ? '主控预设已保存（人设或工具改动需重启 DSH 生效）'
                  : '主控技能已保存，下一轮对话立即生效')
              } else {
                props.flash('Agent 配置已保存，下一轮派发立即生效')
              }
            }
          } catch (err) {
            if (typeof props.flash === 'function') props.flash('保存失败：' + messageOf(err))
          } finally {
            setExpertSaving(false)
          }
        }
        const doDeleteExpert = async () => {
          if (!cur || cur.builtin || expertSaving) return
          const ok = await confirmDialog('确定删除自定义 Agent「' + cur.name + '」？')
          if (!ok) return
          setExpertSaving(true)
          try {
            const res = await vaultApiPost('/studio-experts-delete', { board: boardKey, id: cur.id })
            if (res && Array.isArray(res.experts)) {
              setExpertsData({
                experts: res.experts,
                availableSkills: Array.isArray(res.availableSkills) ? res.availableSkills : avail,
                globalSkills: Array.isArray(res.globalSkills) ? res.globalSkills : globalList,
                availableTools: Array.isArray(res.availableTools) ? res.availableTools : availTools,
                restartPending: res.restartPending === true,
              })
              const first = res.experts[0] || null
              setActiveExpertId(first ? first.id : '')
              setExpertDraft(first ? {
                ...first,
                skills: Array.isArray(first.skills) ? [...first.skills] : [],
                tools: Array.isArray(first.tools) ? [...first.tools] : [],
                isNew: false,
              } : null)
            }
            if (typeof props.flash === 'function') props.flash('已删除自定义 Agent')
          } catch (err) {
            if (typeof props.flash === 'function') props.flash('删除失败：' + messageOf(err))
          } finally {
            setExpertSaving(false)
          }
        }

        const isLeadCur = !cur || cur.kind === 'lead'
        const curCoreSet = new Set(cur && Array.isArray(cur.coreSkills) ? cur.coreSkills : [])
        const leadLabelByBoard = { write: '写作主控技能（预设注入）', copy: '文案主控技能（预设注入）', vault: '素材主控技能（预设注入）' }
        const leadSkills = avail.filter((sk) => sk && sk.scope === 'lead')
        const subSkills = avail.filter((sk) => sk && sk.scope === 'subagent').slice().sort((a, b) => {
          const ac = curCoreSet.has(a.name) ? 0 : 1
          const bc = curCoreSet.has(b.name) ? 0 : 1
          return ac - bc
        })
        const importedSkills = avail.filter((sk) => sk && sk.scope === 'imported')
        const skillGroups = []
        if (isLeadCur) {
          skillGroups.push([leadLabelByBoard[boardKey] || '主控技能', leadSkills, 'lead'])
          if (importedSkills.length > 0) skillGroups.push(['已从全局导入（按需挂载）', importedSkills, 'imported'])
        } else {
          skillGroups.push(['子智能体技能（核心优先）', subSkills, 'subagent'])
          if (importedSkills.length > 0) skillGroups.push(['已从全局导入（按需挂载）', importedSkills, 'imported'])
        }
        /* 统计本板块内哪些技能同时挂载在多个 Agent 上 */
        const sharedOwnersOf = (skillName) => {
          const owners = []
          for (const exp of list) {
            if (!exp || (cur && exp.id === cur.id)) continue
            if (Array.isArray(exp.skills) && exp.skills.includes(skillName)) owners.push(exp.name || exp.id)
          }
          return owners
        }
        const curSharedAlerts = cur
          ? (cur.skills || []).map((sn) => ({ name: sn, owners: sharedOwnersOf(sn) })).filter((x) => x.owners.length > 0)
          : []

        return h('div', { className: 'wbg-exp-wrap' },
          h('aside', { className: 'wbg-exp-list' },
            h('div', { className: 'wbg-exp-list-h' },
              h('span', null, 'AGENT 列表'),
              h('button', { type: 'button', className: 'wbg-crefresh', onClick: startNewExpert }, '+ 新建 Agent'),
            ),
            h('div', { className: 'wbg-exp-items' },
              list.map((exp) => h('button', {
                key: exp.id,
                type: 'button',
                className: 'wbg-exp-item',
                'data-active': cur && cur.id === exp.id ? 'true' : 'false',
                onClick: () => selectExpert(exp),
              },
                h('div', { className: 'wbg-exp-item-top' },
                  h('strong', null, exp.name),
                  h('span', { className: exp.kind === 'lead' ? 'wbg-exp-kind is-lead' : 'wbg-exp-kind' }, exp.kind === 'lead' ? '主控预设' : (exp.builtin ? '子智能体' : '自定义')),
                ),
                h('div', { className: 'wbg-exp-item-role' }, exp.role || exp.id),
              )),
            ),
          ),
          h('section', { className: 'wbg-exp-detail' },
            !cur
              ? h('div', { className: 'wbg-console-empty' }, '请从左侧选择一个 Agent 进行配置')
              : h(Fragment, null,
                h('div', { className: 'wbg-exp-sec', 'data-sec': 'info' },
                  h('div', { className: 'wbg-exp-sec-h' },
                    h('span', { className: 'wbg-exp-sec-title' }, '基础信息'),
                  ),
                  h('div', { className: 'wbg-exp-sec-body' },
                    h('div', { className: 'wbg-exp-form-row' },
                      h('label', { className: 'wbg-exp-field' },
                        h('span', null, 'Agent 名称'),
                        h('input', {
                          type: 'text',
                          className: 'wbg-exp-input', spellCheck: false,
                          value: cur.name || '',
                          onChange: (e) => setExpertDraft({ ...cur, name: e.target.value }),
                        }),
                      ),
                      h('label', { className: 'wbg-exp-field' },
                        h('span', null, cur.isNew ? 'Agent ID（英文标识）' : 'Agent ID'),
                        cur.isNew
                          ? h('input', {
                            type: 'text',
                            className: 'wbg-exp-input', spellCheck: false,
                            value: cur.id || '',
                            onChange: (e) => setExpertDraft({ ...cur, id: e.target.value }),
                          })
                          : h('code', { className: 'wbg-exp-path' }, cur.id || ''),
                      ),
                    ),
                    h('label', { className: 'wbg-exp-field' },
                      h('span', null, '职责简介'),
                      h('input', {
                        type: 'text',
                        className: 'wbg-exp-input', spellCheck: false,
                        value: cur.role || '',
                        placeholder: '一句话描述这个 Agent 负责什么工作',
                        onChange: (e) => setExpertDraft({ ...cur, role: e.target.value }),
                      }),
                    ),
                  ),
                ),
                h('div', { className: 'wbg-exp-sec', 'data-sec': 'persona' },
                  h('div', { className: 'wbg-exp-sec-h' },
                    h('span', { className: 'wbg-exp-sec-title' }, cur.kind === 'lead' ? '预设提示词（主控 persona.prefix）' : '预设提示词（主控派发时注入）'),
                    h('span', { className: 'wbg-exp-muted' }, cur.kind === 'lead' ? '写回 cordis.patch.yml' : '与技能分离，保存后下轮派发立即生效'),
                  ),
                  h('div', { className: 'wbg-exp-sec-body' },
                    h('textarea', {
                      className: 'wbg-exp-textarea',
                      spellCheck: false,
                      value: cur.persona || '',
                      placeholder: '在这里配置该 Agent 的角色人设、边界与汇报格式…',
                      onChange: (e) => setExpertDraft({ ...cur, persona: e.target.value }),
                    }),
                  ),
                ),
                cur.kind === 'lead'
                  ? h('div', { className: 'wbg-exp-sec', 'data-sec': 'tools' },
                    h('div', { className: 'wbg-exp-sec-h' },
                      h('span', { className: 'wbg-exp-sec-title' }, '挂载工具（Tools）'),
                      h('span', { className: 'wbg-exp-muted' }, '写入 cordis.patch.yml · 增减后需重启 DSH 生效 · 悬停查看详情'),
                    ),
                    h('div', { className: 'wbg-exp-sec-body' },
                      h('div', { className: 'wbg-exp-tools-compact' },
                        availTools.map((tl) => {
                          const checked = (cur.tools || []).includes(tl.id)
                          const activeList = Array.isArray(cur.activeTools) ? cur.activeTools : null
                          const pendingRestart = activeList !== null && checked !== activeList.includes(tl.id)
                          return h('label', { key: tl.id, className: checked ? 'wbg-exp-tool-mini is-on' : 'wbg-exp-tool-mini', title: tl.desc || tl.label },
                            h('input', { type: 'checkbox', checked, onChange: () => toggleTool(tl.id) }),
                            h('span', { className: 'wbg-exp-tool-mini-t' }, tl.label),
                            pendingRestart ? h('span', { className: 'wbg-exp-pending' }, '待重启') : null,
                          )
                        }),
                      ),
                    ),
                  )
                  : null,
                h('div', { className: 'wbg-exp-sec', 'data-sec': 'skills' },
                  h('div', { className: 'wbg-exp-sec-h' },
                    h('span', { className: 'wbg-exp-sec-title' }, '挂载技能（Skills）'),
                    h('div', { className: 'wbg-exp-sec-actions' },
                      h('span', { className: 'wbg-exp-muted' }, '已挂载 ' + (cur.skills || []).length + ' 项'),
                      h('button', {
                        type: 'button',
                        className: 'wbg-import-btn',
                        onClick: () => { setGlobalQuery(''); setGlobalPreview(null); setGlobalOpen(true) },
                      }, '+ 从全局导入'),
                    ),
                  ),
                  h('div', { className: 'wbg-exp-sec-body' },
                    h('div', { className: 'wbg-exp-muted' }, isLeadCur ? '勾选只在本助手生效；未注入全局技能，如需复用请点右上角「+ 从全局导入」。' : '子智能体仅可挂载子智能体专属技能或从全局导入的技能（不显示主控技能）。'),
                    curSharedAlerts.length > 0
                      ? h('div', { className: 'wbg-shared-warn', role: 'status' },
                        h('strong', null, '⚠ 技能共用提醒：'),
                        h('span', null, curSharedAlerts.map((item) => '「' + item.name + '」同时挂在 ' + item.owners.join('、')).join('；') + '。多个智能体共用同一套技能可能导致职责重叠或指令冲突，请确认是否刻意复用。'),
                      )
                      : null,
                    h('div', { className: 'wbg-exp-groups' },
                      skillGroups.map(([gName, items, gScope]) => h('div', { key: gName, className: 'wbg-exp-group' },
                        h('div', { className: 'wbg-exp-group-t' }, gName),
                        items.length === 0
                          ? h('div', { className: 'wbg-skill-empty-slot' }, gScope === 'lead' ? '当前板块暂未内置主控技能，可点击右上角「+ 从全局导入」按需挂载。' : '当前板块暂未内置子智能体技能，可点击右上角「+ 从全局导入」按需挂载。')
                          : h('div', { className: 'wbg-skill-grid' },
                            items.map((sk) => {
                              const on = (cur.skills || []).includes(sk.name)
                              const isPrev = previewSkill && previewSkill.name === sk.name
                              const isCore = curCoreSet.has(sk.name)
                              const sharedWith = sharedOwnersOf(sk.name)
                              const summary = sk.description || sk.inactiveReason || '暂无简介'
                              const tipParts = []
                              if (isCore) tipParts.push('核心技能（取消挂载前会弹出防呆确认）')
                              if (sharedWith.length > 0) tipParts.push('同时挂载于：' + sharedWith.join('、'))
                              if (sk.workshopGroup) tipParts.push('工坊分组: ' + sk.workshopGroup)
                              if (sk.description) tipParts.push(sk.description); else if (sk.path) tipParts.push(sk.path)
                              return h('div', {
                                key: gName + ':' + sk.name,
                                className: on ? 'wbg-skill-card is-on' : 'wbg-skill-card',
                                title: tipParts.join("\n") || sk.name,
                                role: 'button',
                                tabIndex: 0,
                                onClick: () => void toggleSkill(sk.name),
                                onKeyDown: (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void toggleSkill(sk.name) }
                                },
                              },
                                h('div', { className: 'wbg-skill-card-top' },
                                  h('span', { className: 'wbg-skill-card-mark' }, on ? '✓' : '+'),
                                  h('strong', { className: 'wbg-skill-card-name' }, sk.name),
                                  isCore ? h('span', { className: 'wbg-skill-core-tag' }, '核心') : null,
                                  sk.scope === 'imported'
                                    ? h('button', {
                                      type: 'button',
                                      className: 'wbg-skill-card-rm',
                                      title: '从本区移出该导入技能',
                                      onClick: (e) => { e.stopPropagation(); void doUnimportGlobal(sk.name) },
                                    }, '移出')
                                    : null,
                                  h('button', {
                                    type: 'button',
                                    className: isPrev ? 'wbg-skill-card-prev is-open' : 'wbg-skill-card-prev',
                                    title: '预览技能全文',
                                    onClick: (e) => { e.stopPropagation(); setPreviewSkill(isPrev ? null : sk) },
                                  }, isPrev ? '收起' : '预览'),
                                ),
                                h('div', { className: 'wbg-skill-card-desc' }, summary),
                                on && sharedWith.length > 0
                                  ? h('div', { className: 'wbg-skill-shared-tag' }, '⚠ 与「' + sharedWith.join('、') + '」共用')
                                  : null,
                              )
                            }),
                          ),
                      )),
                    ),
                    previewSkill
                      ? h('div', { className: 'wbg-skill-preview' },
                        h('div', { className: 'wbg-skill-preview-h' },
                          h('strong', null, previewSkill.name),
                          previewSkill.path ? h('code', null, previewSkill.path) : null,
                          h('button', { type: 'button', className: 'wbg-crefresh', onClick: () => setPreviewSkill(null) }, '关闭预览'),
                        ),
                        h('pre', { className: 'wbg-skill-preview-body' }, previewSkill.content || previewSkill.description || '（无正文内容）'),
                      )
                      : null,
                  ),
                ),
                globalOpen
                  ? (() => {
                    const q = globalQuery.trim().toLowerCase()
                    const filteredGlobal = q === ''
                      ? globalList
                      : globalList.filter((g) => (g.name + ' ' + g.description + ' ' + g.workshopGroup).toLowerCase().includes(q))
                    return h('div', {
                      className: 'wb-confirm-backdrop',
                      role: 'dialog',
                      'aria-modal': 'true',
                      onClick: (e) => { if (e.target === e.currentTarget) setGlobalOpen(false) },
                    },
                      h('div', { className: 'wbg-gskill-modal' },
                        h('div', { className: 'wbg-gskill-head' },
                          h('strong', null, '从全局技能工坊按需导入'),
                          h('button', { type: 'button', className: 'wbg-crefresh', onClick: () => setGlobalOpen(false) }, '关闭'),
                        ),
                        h('input', {
                          type: 'search',
                          className: 'wbg-exp-input',
                          autoFocus: true,
                          value: globalQuery,
                          placeholder: '搜索全局技能名称、分组或简介…',
                          onChange: (e) => setGlobalQuery(e.target.value),
                        }),
                        h('div', { className: 'wbg-gskill-list' },
                          filteredGlobal.length === 0
                            ? h('div', { className: 'wbg-cevents-empty' }, globalList.length === 0 ? '未读到技能工坊全局技能（请确认技能工坊已启用）' : '没有匹配的全局技能')
                            : filteredGlobal.map((gs) => h('div', { key: gs.name, className: 'wbg-gskill-row' },
                              h('div', { className: 'wbg-gskill-info' },
                                h('div', { className: 'wbg-gskill-top' },
                                  h('strong', null, gs.name),
                                  gs.workshopGroup ? h('span', { className: 'wbg-gskill-grp' }, gs.workshopGroup) : null,
                                ),
                                h('div', { className: 'wbg-gskill-desc' }, gs.description || gs.path || '暂无简介'),
                              ),
                              h('div', { className: 'wbg-gskill-acts' },
                                h('button', {
                                  type: 'button',
                                  className: 'wbg-crefresh',
                                  onClick: () => setGlobalPreview(globalPreview && globalPreview.name === gs.name ? null : gs),
                                }, globalPreview && globalPreview.name === gs.name ? '收起' : '预览'),
                                gs.local
                                  ? h('span', { className: 'wbg-gskill-done' }, '本区内置')
                                  : gs.imported
                                    ? h('button', {
                                      type: 'button',
                                      className: 'wbg-crefresh',
                                      disabled: globalBusy,
                                      onClick: () => void doImportGlobal(gs),
                                    }, '已导入 · 勾选')
                                    : h('button', {
                                      type: 'button',
                                      className: 'dn-btn dn-btn-primary',
                                      disabled: globalBusy,
                                      onClick: () => void doImportGlobal(gs),
                                    }, '导入并挂载'),
                              ),
                            )),
                        ),
                        globalPreview
                          ? h('div', { className: 'wbg-skill-preview wbg-gskill-prev' },
                            h('div', { className: 'wbg-skill-preview-h' },
                              h('strong', null, globalPreview.name),
                              globalPreview.path ? h('code', null, globalPreview.path) : null,
                              h('button', { type: 'button', className: 'wbg-crefresh', onClick: () => setGlobalPreview(null) }, '关闭预览'),
                            ),
                            h('pre', { className: 'wbg-skill-preview-body' }, globalPreview.content || globalPreview.description || '（无正文内容）'),
                          )
                          : null,
                      ),
                    )
                  })()
                  : null,
                h('div', { className: 'wbg-exp-foot' },
                  h('button', {
                    type: 'button',
                    className: 'dn-btn dn-btn-primary',
                    disabled: expertSaving,
                    onClick: () => void doSaveExpert(),
                  }, expertSaving ? '保存中…' : '保存配置'),
                  !cur.builtin && !cur.isNew
                    ? h('button', {
                      type: 'button',
                      className: 'dn-btn wbg-exp-del',
                      disabled: expertSaving,
                      onClick: () => void doDeleteExpert(),
                    }, '删除 Agent')
                    : null,
                ),
              ),
          ),
        )
      }

      return h('div', { className: 'wbg-console' },
        h('div', { className: 'wbg-console-topbar' },
          h('div', { className: 'wbg-console-top-l' },
            h('span', { className: 'wbg-console-top-title' }, boardTitle),
            h('div', { className: 'wbg-console-seg', role: 'tablist', 'aria-label': '控制台视图切换' },
              h('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': view === 'overview' ? 'true' : 'false',
                className: view === 'overview' ? 'wbg-console-seg-btn is-active' : 'wbg-console-seg-btn',
                onClick: () => setView('overview'),
              }, '运行概览'),
              h('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': view === 'experts' ? 'true' : 'false',
                className: view === 'experts' ? 'wbg-console-seg-btn is-active' : 'wbg-console-seg-btn',
                onClick: () => {
                  setView('experts')
                  void loadExperts()
                },
              }, 'Agent 配置'),
              h('button', {
                type: 'button',
                role: 'tab',
                'aria-selected': view === 'skills' ? 'true' : 'false',
                className: view === 'skills' ? 'wbg-console-seg-btn is-active' : 'wbg-console-seg-btn',
                onClick: () => {
                  setView('skills')
                  void loadDiskSkills()
                },
              }, '技能管理'),
            ),
            showProjects && projects.length > 0
              ? h('select', {
                className: 'wbg-console-select',
                value: activeProject,
                onChange: (event) => { if (typeof props.onSelectProject === 'function') props.onSelectProject(event.target.value) },
              }, projects.map((item) => h('option', { key: item.path, value: item.path }, item.name)))
              : null,
          ),
          h('div', { className: 'wbg-console-top-r' },
            h('span', { className: leadRunning ? 'wbg-cpill is-run' : 'wbg-cpill' }, leadRunning ? '助手运行中…' : '助手空闲'),
            h('button', {
              type: 'button',
              className: 'wbg-console-back',
              onClick: () => { if (typeof props.onBackToEditor === 'function') props.onBackToEditor() },
            }, '← ' + backLabel),
          ),
        ),
        expertsData.restartPending === true
          ? h('div', { className: 'wbg-restart-banner', role: 'status' },
            h('span', { className: 'wbg-restart-dot' }),
            h('span', null, '检测到主控预设或工具配置有未生效的改动，重启 DSH 后自动生效（此提示将在重启后消失）。'),
          )
          : null,
        view === 'experts'
          ? renderExpertsPanel()
          : view === 'skills'
            ? (() => {
              const hasFocus = activeRouteSrc !== '' || hoverSkillName !== ''
              const isEdgeFocused = (ln) => {
                if (activeRouteSrc !== '') return ln.from === activeRouteSrc
                if (hoverSkillName !== '') return ln.from === hoverSkillName || ln.to === hoverSkillName
                return false
              }
              const focusNodeSet = new Set()
              if (hasFocus) {
                if (activeRouteSrc !== '') focusNodeSet.add(activeRouteSrc)
                if (hoverSkillName !== '') focusNodeSet.add(hoverSkillName)
                for (const e of skillGraph.edges) {
                  if (isEdgeFocused(e)) { focusNodeSet.add(e.from); focusNodeSet.add(e.to) }
                }
              }
              return h('div', { className: 'wbg-dskills' },
                h('div', { className: 'wbg-dskills-bar' },
                  h('div', { className: 'wbg-cpanel-hl' },
                    h('strong', { className: 'wbg-cpanel-title' }, '本区磁盘技能（三区隔离）'),
                    h('span', { className: 'wbg-cpanel-stat' }, '共扫描到 ' + diskSkills.length + ' 个技能' + (skillGraph.edges.length > 0 ? ' · ' + skillGraph.edges.length + ' 条路由连线' : '')),
                  ),
                  h('button', {
                    type: 'button',
                    className: 'wbg-crefresh',
                    disabled: diskSkillsLoading,
                    onClick: () => void loadDiskSkills(),
                  }, diskSkillsLoading ? '扫描中…' : '重新扫描磁盘'),
                ),
                skillGraph.routers.length > 0
                  ? h('div', { className: 'wbg-smap-legend' },
                    h('span', { className: 'wbg-smap-legend-k' }, '主路由颜色：'),
                    h('button', {
                      type: 'button',
                      className: activeRouteSrc === '' ? 'wbg-smap-pill is-active' : 'wbg-smap-pill',
                      onClick: () => setActiveRouteSrc(''),
                    }, '全部'),
                    skillGraph.routers.map((rt) => {
                      const cIdx = skillGraph.routerColorMap.get(rt.name)
                      const isOn = activeRouteSrc === rt.name
                      return h('button', {
                        key: rt.name,
                        type: 'button',
                        className: isOn ? 'wbg-smap-pill is-active' : 'wbg-smap-pill',
                        'data-color': String(cIdx),
                        title: '点击锁定/取消高亮主路由：' + rt.name,
                        onClick: () => setActiveRouteSrc((cur) => (cur === rt.name ? '' : rt.name)),
                        onMouseEnter: () => setHoverSkillName(rt.name),
                        onMouseLeave: () => setHoverSkillName((cur) => (cur === rt.name ? '' : cur)),
                      },
                        h('span', { className: 'wbg-smap-swatch' }),
                        h('span', null, rt.name),
                        h('span', { className: 'wbg-smap-cnt' }, String(rt.routedSkills.length)),
                      )
                    }),
                  )
                  : null,
                diskSkills.length === 0
                  ? h('div', { className: 'wbg-cevents-empty' }, diskSkillsLoading ? '正在扫描本区技能目录…' : '当前板块磁盘上还没有任何专属技能目录。')
                  : (() => {
                    const selSkill = diskSkills.find((s) => s.name === selectedSkillName) || diskSkills[0] || null
                    const selIsPrev = Boolean(selSkill && diskPreview && diskPreview.relDir === selSkill.relDir)
                    return h('div', { className: 'wbg-skills-layout' },
                      h('div', { className: 'wbg-smap-canvas', ref: skillCanvasRef },
                        skillLines.length > 0
                          ? h('svg', { className: 'wbg-smap-svg', 'aria-hidden': 'true' },
                            skillLines.map((ln) => {
                              const focused = hasFocus && isEdgeFocused(ln)
                              const dimmed = hasFocus && !focused
                              const cls = 'wbg-smap-edge' + (focused ? ' is-focus' : dimmed ? ' is-dim' : '')
                              return h('g', { key: ln.key, className: cls, 'data-color': String(ln.colorIdx) },
                                h('path', { className: 'wbg-smap-path', d: ln.d }),
                                h('circle', { className: 'wbg-smap-dot', cx: ln.x1, cy: ln.y1, r: 3.5 }),
                                h('polygon', { className: 'wbg-smap-arrow', points: ln.arrow }),
                              )
                            }),
                          )
                          : null,
                        skillGraph.tiers.map((tier) => h('div', { key: tier.key, className: 'wbg-smap-tier' },
                          h('div', { className: 'wbg-smap-tier-h' },
                            h('div', { className: 'wbg-cpanel-title' }, tier.title),
                            h('span', { className: 'wbg-cpanel-stat' }, tier.items.length + ' 项'),
                          ),
                          h('div', { className: 'wbg-dskills-grid' },
                            tier.items.map((sk) => {
                              const isPrev = diskPreview && diskPreview.relDir === sk.relDir
                              const rColor = skillGraph.routerColorMap.get(sk.name)
                              const isCardFocus = hasFocus && focusNodeSet.has(sk.name)
                              const isCardDim = hasFocus && !isCardFocus
                              const isSelected = selSkill && selSkill.name === sk.name
                              return h('div', {
                                key: sk.relDir,
                                ref: (el) => { if (el) skillNodeRefs.current[sk.name] = el; else delete skillNodeRefs.current[sk.name] },
                                className: 'wbg-dskill-card',
                                'data-route-color': rColor !== undefined ? String(rColor) : undefined,
                                'data-focus': isCardFocus ? 'true' : undefined,
                                'data-dim': isCardDim ? 'true' : undefined,
                                'data-selected': isSelected ? 'true' : undefined,
                                onClick: () => setSelectedSkillName(sk.name),
                                onMouseEnter: () => setHoverSkillName(sk.name),
                                onMouseLeave: () => setHoverSkillName((cur) => (cur === sk.name ? '' : cur)),
                              },
                                h('div', { className: 'wbg-dskill-top' },
                                  rColor !== undefined ? h('span', { className: 'wbg-smap-rcdot', 'data-color': String(rColor), title: '主路由节点' }) : null,
                                  h('strong', null, sk.name),
                                  h('code', { className: 'wbg-dskill-path' }, sk.relDir),
                                  h('div', { className: 'wbg-dskill-acts' },
                                    h('button', {
                                      type: 'button',
                                      className: isPrev ? 'wbg-skill-card-prev is-open' : 'wbg-skill-card-prev',
                                      onClick: (e) => { e.stopPropagation(); setSelectedSkillName(sk.name); setDiskPreview(isPrev ? null : sk) },
                                    }, isPrev ? '收起' : '预览'),
                                    h('button', {
                                      type: 'button',
                                      className: 'wbg-dskill-del',
                                      onClick: (e) => { e.stopPropagation(); void doDeleteDiskSkill(sk) },
                                    }, '删除'),
                                  ),
                                ),
                                sk.description ? h('div', { className: 'wbg-dskill-desc' }, sk.description) : null,
                                h('div', { className: 'wbg-dskill-meta' },
                                  sk.mountedOn && sk.mountedOn.length > 0
                                    ? h('span', { className: 'wbg-dskill-tag is-mounted' }, '已挂载：' + sk.mountedOn.join('、'))
                                    : h('span', { className: 'wbg-dskill-tag' }, '未挂载'),
                                  sk.references && sk.references.length > 0
                                    ? h('span', { className: 'wbg-dskill-tag' }, '参考资料 ' + sk.references.length + ' 份')
                                    : null,
                                ),
                                sk.routedSkills && sk.routedSkills.length > 0
                                  ? h('div', { className: 'wbg-dskill-routed' },
                                    h('span', { className: 'wbg-dskill-routed-k' }, '路由子技能 →'),
                                    sk.routedSkills.map((rs) => h('button', {
                                      key: rs.name,
                                      type: 'button',
                                      className: 'wbg-dskill-routed-chip',
                                      'data-color': rColor !== undefined ? String(rColor) : undefined,
                                      title: rs.description || rs.group || '',
                                      onClick: (e) => { e.stopPropagation(); setActiveRouteSrc((cur) => (cur === sk.name ? '' : sk.name)) },
                                    }, rs.name)),
                                  )
                                  : null,
                              )
                            }),
                          ),
                        )),
                      ),
                      selSkill
                        ? h('aside', { className: 'wbg-skill-inspector' },
                          h('div', { className: 'wbg-insp-k' }, '已选中技能'),
                          h('div', { className: 'wbg-insp-title-row' },
                            h('strong', { className: 'wbg-insp-name' }, selSkill.name),
                            h('span', { className: 'wbg-insp-badge' },
                              selSkill.routedSkills && selSkill.routedSkills.length > 0 ? '主路由' : '子技能'),
                          ),
                          h('div', { className: 'wbg-insp-desc' }, selSkill.description || '暂无技能说明'),
                          h('div', { className: 'wbg-insp-sec' },
                            h('div', { className: 'wbg-insp-sec-k' }, '挂载状态'),
                            selSkill.mountedOn && selSkill.mountedOn.length > 0
                              ? h('div', { className: 'wbg-insp-chips' },
                                selSkill.mountedOn.map((m) => h('span', { key: m, className: 'wbg-dskill-tag is-mounted' }, m)))
                              : h('span', { className: 'wbg-dskill-tag' }, '当前未挂载到任何 Agent'),
                          ),
                          h('div', { className: 'wbg-insp-sec' },
                            h('div', { className: 'wbg-insp-sec-k' }, '磁盘路径'),
                            h('code', { className: 'wbg-insp-path' }, selSkill.relDir),
                          ),
                          selSkill.routedSkills && selSkill.routedSkills.length > 0
                            ? h('div', { className: 'wbg-insp-sec' },
                              h('div', { className: 'wbg-insp-sec-k' }, '下游路由子技能 (' + selSkill.routedSkills.length + ')'),
                              h('div', { className: 'wbg-insp-chips' },
                                selSkill.routedSkills.map((rs) => h('button', {
                                  key: rs.name,
                                  type: 'button',
                                  className: 'wbg-dskill-routed-chip',
                                  onClick: () => setSelectedSkillName(rs.name),
                                }, rs.name))),
                            )
                            : null,
                          selSkill.references && selSkill.references.length > 0
                            ? h('div', { className: 'wbg-insp-sec' },
                              h('div', { className: 'wbg-insp-sec-k' }, '参考资料'),
                              h('div', { className: 'wbg-insp-chips' },
                                selSkill.references.map((rf) => h('span', { key: rf, className: 'wbg-dskill-tag' }, rf))),
                            )
                            : null,
                          h('div', { className: 'wbg-insp-foot' },
                            h('button', {
                              type: 'button',
                              className: 'wbg-insp-btn',
                              onClick: () => setDiskPreview(selIsPrev ? null : selSkill),
                            }, selIsPrev ? '收起文档' : '预览文档'),
                            h('button', {
                              type: 'button',
                              className: 'wbg-insp-btn is-danger',
                              onClick: () => void doDeleteDiskSkill(selSkill),
                            }, '移入回收站'),
                          ),
                        )
                        : null,
                    )
                  })(),
                diskPreview
                  ? h('div', { className: 'wbg-skill-preview' },
                    h('div', { className: 'wbg-skill-preview-h' },
                      h('strong', null, diskPreview.name),
                      h('code', null, diskPreview.relDir + '/SKILL.md'),
                      h('button', { type: 'button', className: 'wbg-crefresh', onClick: () => setDiskPreview(null) }, '关闭预览'),
                    ),
                    h('pre', { className: 'wbg-skill-preview-body' }, diskPreview.content || '（空）'),
                  )
                  : null,
              )
            })()
            : h(Fragment, null,
            h('div', { className: 'wbg-console-grid' },
              h('section', { className: 'wbg-cpanel' },
                h('div', { className: 'wbg-cpanel-h' },
                  h('div', { className: 'wbg-cpanel-hl' },
                    h('div', { className: 'wbg-cpanel-title' }, 'Agent 网络'),
                    h('span', { className: 'wbg-cpanel-stat' }, activeCount + '/' + (roster.length + 1) + ' 已激活 · ' + runningCount + ' 运行中'),
                  ),
                  h('div', { className: 'wbg-cpanel-badges' },
                    commTargets.length > 0 ? h('span', { className: 'wbg-cpill is-run' }, '通讯中: ' + commTargets.map((c) => c.label).join('、')) : null,
                    h('button', { type: 'button', className: 'wbg-crefresh', onClick: () => { if (typeof props.onRefreshSubagents === 'function') props.onRefreshSubagents() } }, '刷新'),
                  ),
                ),
                h('div', { className: 'wbg-net-canvas', ref: netCanvasRef },
                  netLines.length > 0 ? h(Fragment, null,
                    h('svg', { className: 'wbg-net-svg', 'aria-hidden': 'true' },
                      netLines.filter((ln) => ln.created || ln.active).map((ln) => h(Fragment, { key: ln.id },
                        h('path', { className: ln.active ? 'wbg-net-link is-active' : 'wbg-net-link is-idle', d: ln.d }),
                        ln.active ? h(Fragment, null, h('circle', { className: 'wbg-net-link-dot', cx: ln.x1, cy: ln.y1, r: 3 }), h('circle', { className: 'wbg-net-link-dot', cx: ln.x2, cy: ln.y2, r: 3 })) : null,
                      )),
                    ),
                    netLines.filter((ln) => ln.active).map((ln) => h('span', { key: 'tag-' + ln.id, className: 'wbg-net-link-tag', style: { left: ln.mx + 'px', top: ln.my + 'px' } }, ln.commKind === 'report' ? '回报中' : ln.commKind === 'message' ? '对话中' : '委派中')),
                  ) : null,
                  h('div', { ref: leadNodeRef, className: 'wbg-net-lead', 'data-created': leadCreated ? 'true' : 'false', 'data-activated': leadActivated ? 'true' : 'false', 'data-run': leadRunning ? 'true' : 'false' },
                    h('div', { className: 'wbg-net-row' }, h('span', { className: 'wbg-net-dot' }), h('strong', null, (leadExpert ? leadExpert.name : '主控助手') + (projectLabel ? ' · ' + projectLabel : '')), h('span', { className: 'wbg-net-tag' }, leadStatusText)),
                    h('div', { className: 'wbg-net-meta' }, leadCreated ? ('会话：' + assistantStatus.sessionId.slice(0, 12) + '… · ' + (leadExpert ? leadExpert.role : '')) : '点击右侧步骤按钮或发消息后自动创建主控会话'),
                  ),
                  roster.length === 0
                    ? h('div', { className: 'wbg-cevents-empty' }, '暂无子智能体 —— 点击上方「AGENT配置」→「+ 新建 Agent」即可添加专属专家。')
                    : h('div', { className: 'wbg-net-children' },
                      roster.map((ag) => h('div', { key: ag.id, ref: (el) => { if (el) subNodeRefs.current[ag.id] = el; else delete subNodeRefs.current[ag.id] }, className: 'wbg-net-node', 'data-status': ag.status, 'data-activated': ag.status !== 'unstarted' ? 'true' : 'false', 'data-comm': (ag.communicating || ag.reportedInActiveTurn) ? 'true' : 'false' },
                        h('div', { className: 'wbg-net-row' }, h('span', { className: 'wbg-net-dot' }), h('strong', null, ag.label), h('span', { className: 'wbg-net-tag' }, statusTextOf(ag))),
                        h('div', { className: 'wbg-net-meta' }, ag.lastSummary || (ag.status === 'unstarted' ? '尚未拉起 · ' + ag.role : ag.role)),
                      )),
                    ),
                ),
              ),
              h('section', { className: 'wbg-cpanel' },
                h('div', { className: 'wbg-cpanel-h' },
                  h('div', { className: 'wbg-cpanel-title' }, props.flowTitle || '创作流程'),
                  steps.length > 0 ? h('span', { className: 'wbg-cpanel-stat' }, steps.filter((s) => s && (s.badgeKind === 'done' || s.exists === true)).length + '/' + steps.length + ' 已完成') : null,
                ),
                steps.length === 0
                  ? h('div', { className: 'wbg-flow-empty' },
                    h('div', { className: 'wbg-flow-empty-t' }, '当前板块暂无固定流程'),
                    h('div', { className: 'wbg-flow-empty-s' }, props.emptyFlowHint || '常用指令已收纳在助手输入框左下角的「专属工具」菜单中。'),
                  )
                  : h('div', { className: 'wbg-console-list' },
                    steps.map((st) => {
                      const isLocked = st.locked === true
                      const badgeKind = st.badgeKind || (isLocked ? 'lock' : (st.exists === true ? 'done' : 'todo'))
                      const badgeText = typeof st.badge === 'string' && st.badge !== '' ? st.badge : (isLocked ? '前置未验收' : (st.exists === true ? '已验收' : '待完成'))
                      return h('div', { key: st.key, className: 'wbg-step-card', 'data-done': badgeKind === 'done' ? 'true' : undefined, 'data-locked': isLocked ? 'true' : undefined },
                        h('div', { className: 'wbg-step-top' },
                          h('span', { className: 'wbg-step-num' }, 'Step ' + st.num),
                          h('strong', { className: 'wbg-step-name' }, st.title),
                          st.target ? h('span', { className: 'wbg-step-target' }, st.target) : null,
                          h('span', { className: 'wbg-step-badge wbg-step-badge-' + badgeKind }, badgeText),
                        ),
                        Array.isArray(st.checks) && st.checks.length > 0
                          ? h('div', { className: 'wbg-step-checks' },
                            st.checks.map((ck, ci) => h('span', { key: ci, className: ck.ok ? 'wbg-step-check is-ok' : 'wbg-step-check' }, (ck.ok ? '✓ ' : '○ ') + ck.label)),
                          )
                          : null,
                        isLocked && st.lockReason
                          ? h('div', { className: 'wbg-step-lock' }, st.lockReason)
                          : null,
                        h('div', { className: 'wbg-step-actions' },
                          (st.actions || []).map((act, idx) => {
                            const btnDisabled = isLocked || act.disabled === true
                            const btnTitle = btnDisabled ? (st.lockReason || '前置步骤未验收通过，暂不可推进') : '点击填入助手输入框，可补充修改后再发送'
                            const isPrimaryStep = !isLocked && badgeKind === 'todo' && idx === 0
                            return h('button', {
                              key: idx,
                              type: 'button',
                              className: isPrimaryStep ? 'dn-btn dn-btn-primary wbg-step-btn' : 'dn-btn wbg-step-btn',
                              disabled: btnDisabled,
                              title: btnTitle,
                              onClick: () => { if (!btnDisabled && typeof props.onDispatch === 'function') props.onDispatch(act.prompt) },
                            }, act.label)
                          }),
                        ),
                      )
                    }),
                  ),
              ),
            ),
            (() => {
              const showBody = allEvents.length > 0 || eventsExpanded
              return h('section', { className: showBody ? 'wbg-cpanel wbg-cevents' : 'wbg-cpanel wbg-cevents is-collapsed' },
                h('div', { className: 'wbg-cpanel-h' },
                  h('div', { className: 'wbg-cpanel-hl' },
                    h('div', { className: 'wbg-cpanel-title' }, '跨 Agent 协作事件'),
                    !showBody
                      ? h('span', { className: 'wbg-cpanel-stat' }, '暂无协作事件，派发任务后自动展开')
                      : h('span', { className: 'wbg-cpanel-stat' }, filteredEvents.length + ' 条'),
                  ),
                  h('div', { className: 'wbg-cpanel-badges' },
                    showBody
                      ? [['all', '全部'], ['delegate', '委派'], ['message', '消息'], ['report', '回报']].map(([k, lbl]) => h('button', {
                        key: k,
                        type: 'button',
                        className: eventFilter === k ? 'wbg-cpill is-active' : 'wbg-cpill',
                        onClick: () => setEventFilter(k),
                      }, lbl))
                      : null,
                    allEvents.length === 0
                      ? h('button', {
                        type: 'button',
                        className: 'wbg-crefresh',
                        onClick: () => setEventsExpanded((v) => !v),
                      }, eventsExpanded ? '收起' : '展开')
                      : null,
                  ),
                ),
                showBody
                  ? (filteredEvents.length === 0
                    ? h('div', { className: 'wbg-cevents-empty' }, '暂无匹配的跨 Agent 协作事件。')
                    : h('div', { className: 'wbg-cevents-list' },
                      filteredEvents.map((ev, i) => h('div', { key: String(ev.seq) + '-' + i, className: 'wbg-cevent-row', 'data-kind': ev.kind },
                        h('span', { className: 'wbg-cevent-kind' }, ev.kind === 'delegate' ? '委派' : ev.kind === 'message' ? '消息' : '回报'),
                        h('strong', { className: 'wbg-cevent-agent' }, ev.agent),
                        h('span', { className: 'wbg-cevent-txt' }, ev.text),
                      )),
                    ))
                  : null,
              )
            })(),
          ),
      )
    }

    function BoardAssistant(props) {
        const t = props.t
        const ctx = props.ctx
        const root = typeof props.root === 'string' ? props.root : ''
        /*
         * 会话隔离（2026-11-18 大王要求）：
         * 文案台和写作台原来共用同一个会话，对话混在一起。
         * 给每个板块一个独立 scope：绑定键 = root + "::" + 板块标记，
         * 于是各板块各自建会话、各自读历史，互不干扰。
         */
        const boardKey = typeof props.boardKey === 'string' && props.boardKey !== '' ? props.boardKey : 'main'
        const scopeId = typeof props.scopeId === 'string' ? props.scopeId : ''
        const requireScope = props.requireScope === true
        const scopeBlocked = requireScope && scopeId === ''
        const scopeRoot = root === '' || scopeBlocked
          ? ''
          : (scopeId !== '' ? root + '::' + boardKey + '::' + scopeId : root + '::' + boardKey)
        const needScopeMsg = () => (root !== '' && scopeBlocked ? t('assistNeedProject') : t('assistNeedWorkspace'))
        const api = useMemo(() => assistantApi(ctx), [ctx])
        const [sessionId, setSessionId] = useState('')
        const [title, setTitle] = useState('')
        const [running, setRunning] = useState(false)
        const [activated, setActivated] = useState(false)
        const [draft, setDraft] = useState('')
        const [busy, setBusy] = useState(false)
        const [error, setError] = useState('')
        const [models, setModels] = useState([])
        const [modelLabel, setModelLabel] = useState('')
        const [modelBusy, setModelBusy] = useState(false)
        const [modelOpen, setModelOpen] = useState(false)
        /* 模型菜单容器（2026-11-18：点外面要能关掉） */
        const modelBoxRef = useRef(null)
        /*
         * 待落地的模型选择（2026-11-18）：
         * 没会话时点模型只暂存在这里，等建好会话再真正 select。
         * ⚠️ 原来 pickModel 里用了 pendingModelRef.current，但从未定义它 ——
         *    没会话时选模型会 ReferenceError。
         */
        const pendingModelRef = useRef(null)
        /* 会话就绪后，把建会话前暂存的模型选择真正落下去（2026-11-26 修） */
        useEffect(() => {
          if (sessionId === '' || pendingModelRef.current === null) return
          const pending = pendingModelRef.current
          pendingModelRef.current = null
          void api.selectModel(sessionId, pending.provider, pending.model).catch((err) => {
            setError(t('assistModelFailed') + messageOf(err))
          })
        }, [api, sessionId])
        /*
         * 技能选择（2026-11-18 大王要求）。
         * skills 是 Host 读来的全部技能（只含 userInvocable）；
         */
        const [skills, setSkills] = useState([])
        const [skillQuery, setSkillQuery] = useState('')
        const [skillPlace, setSkillPlace] = useState(null)
        const [skillOpen, setSkillOpen] = useState(false)
        const skillBoxRef = useRef(null)
        const [toolOpen, setToolOpen] = useState(false)
        const toolBoxRef = useRef(null)
        const [leadSkills, setLeadSkills] = useState([])
        const loadLeadSkills = async () => {
          const bk = typeof props.boardKey === 'string' && props.boardKey !== '' ? props.boardKey : 'write'
          try {
            const res = await vaultApiGet('/studio-experts?board=' + encodeURIComponent(bk))
            if (!res || !Array.isArray(res.experts)) { setLeadSkills([]); return }
            const lead = res.experts.find((e) => e && e.id === 'lead')
            const mounted = lead && Array.isArray(lead.skills) ? lead.skills : []
            const catalog = Array.isArray(res.availableSkills) ? res.availableSkills : []
            const byName = new Map(catalog.map((s) => [s && s.name, s]))
            const list = mounted.map((name) => {
              const info = byName.get(name) || {}
              const desc = typeof info.description === 'string' ? info.description.trim() : ''
              const colonIdx = desc.search(/[：:]/)
              const cnTitle = colonIdx > 0 && colonIdx <= 18 ? desc.slice(0, colonIdx).trim() : ''
              const shortDesc = cnTitle !== '' ? desc.slice(colonIdx + 1).trim() : desc
              return { name, cnTitle, desc: shortDesc || desc }
            })
            setLeadSkills(list)
          } catch {
            /* 忽略加载异常，保留上次列表 */
          }
        }
        useEffect(() => {
          void loadLeadSkills()
        }, [props.boardKey])
        /*
         * 聊天记录（2026-11-18）：原来右栏只有输入框，看不到聊了什么。
         * 从 Host /ai-history 读整段历史，只读。
         */
        const [messages, setMessages] = useState([])
        const [historyLoading, setHistoryLoading] = useState(false)
        const [historyMore, setHistoryMore] = useState(false)
        const [pendingInfo, setPendingInfo] = useState(null)
        const [optimisticUser, setOptimisticUser] = useState(null)
        const [aborting, setAborting] = useState(false)
        const [presetFallback, setPresetFallback] = useState(false)
        const [copiedIdx, setCopiedIdx] = useState(-1)
        const abortReqRef = useRef(false)
        const pollTokenRef = useRef(0)
        const msgListRef = useRef(null)
        useEffect(() => {
          let alive = true
          if (boardKey !== 'write' && boardKey !== 'copy' && boardKey !== 'vault') return () => { alive = false }
          vaultApiGet('/studio-preset?board=' + encodeURIComponent(boardKey))
            .then((data) => {
              if (alive && data && data.wanted && data.matched === false) setPresetFallback(true)
            })
            .catch(() => {})
          return () => { alive = false }
        }, [boardKey])
        /* 按 scopeRoot 隔离会话预热（2026-11-27） */
        const warmScopeRef = useRef('')
        /* 会话建立中（防连点，2026-11-18 会话区常驻配套） */
        const [sessionBusy, setSessionBusy] = useState(false)
        /*
         * 二次确认（2026-11-18 需求2：点「新会话」「归档」防误触）。
         * 第一次点只把按钮变成「确认…？」，3 秒内再点才真执行；
         * 超时或点其他地方自动复原。不用系统 confirm —— 那会阻塞界面。
         */
        const [confirmSess, setConfirmSess] = useState('')
        const confirmTimer = useRef(null)
        /* 合并后的「会话 ▾」下拉开关（2026-11-26 方案 4A） */
        const [sessMenuOpen, setSessMenuOpen] = useState(false)
        const [sessHistory, setSessHistory] = useState([])
        const sessBoxRef = useRef(null)

        const refreshBindingHistory = async (targetScope) => {
          const key = typeof targetScope === 'string' ? targetScope : scopeRoot
          if (key === '') { setSessHistory([]); return null }
          const info = await api.loadBindingInfo(key)
          setSessHistory(Array.isArray(info.history) ? info.history : [])
          return info
        }
        useEffect(() => {
          if (!sessMenuOpen) return undefined
          if (typeof document === 'undefined') return undefined
          const onDown = (event) => {
            const box = sessBoxRef.current
            const node = event && event.target
            if (box && node && typeof box.contains === 'function' && box.contains(node)) return
            setSessMenuOpen(false)
            setConfirmSess('')
          }
          document.addEventListener('mousedown', onDown)
          return () => document.removeEventListener('mousedown', onDown)
        }, [sessMenuOpen])
        const askConfirm = (kind) => {
          setConfirmSess(kind)
          if (confirmTimer.current) clearTimeout(confirmTimer.current)
          confirmTimer.current = setTimeout(() => {
            confirmTimer.current = null
            setConfirmSess('')
          }, 3000)
        }
        /* 删除会话中（2026-11-18 会话卡片配套） */
        const [deletingSess, setDeletingSess] = useState(false)
        /*
         * 助手栏收起态（2026-11-18 大王要求：写作助手要能收起到侧边去）。
         * 收起时只剩一条竖直窄条，点它或按钮展开 —— 正文区拿回 268px 宽度。
         */
        const [collapsed, setCollapsed] = useState(false)
        /*
         * 右栏上下两段各自收起（2026-11-25 大王要求：目录和助手要能单独收，
         * 往上收 / 往下收，互不影响）。和上面那个 collapsed 不是一回事 ——
         * collapsed 是整条侧边栏收成 30px 窄条。
         */
        const outlineCount = typeof props.outlineCount === 'number' ? props.outlineCount : 0
        const hasOutlineItems = outlineCount > 0
        const [outlineFolded, setOutlineFolded] = useState(() => !hasOutlineItems)
        const [chatFolded, setChatFolded] = useState(false)
        useEffect(() => {
          if (props.outline === undefined || props.outline === null) return
          setOutlineFolded(!hasOutlineItems)
        }, [hasOutlineItems])
        /* 目录与助手上下拖拽高度（2026-11-27 持久化到 localStorage） */
        const [outlineH, setOutlineH] = useState(() => {
          try {
            const v = Number(window.localStorage.getItem('dsh-notes:outlineH'))
            return Number.isFinite(v) && v >= 88 ? Math.min(520, v) : 210
          } catch { return 210 }
        })
        useEffect(() => {
          try { window.localStorage.setItem('dsh-notes:outlineH', String(outlineH)) } catch {}
        }, [outlineH])
        const onOutlineResize = (event) => {
          if (outlineFolded || chatFolded) return
          event.preventDefault()
          const startY = event.clientY
          const base = outlineH
          const onMove = (moveEvent) => {
            setOutlineH(Math.min(520, Math.max(88, base + (moveEvent.clientY - startY))))
          }
          const onUp = () => {
            document.removeEventListener('mousemove', onMove)
            document.removeEventListener('mouseup', onUp)
            document.body.classList.remove('dsh-resizing-y')
          }
          document.body.classList.add('dsh-resizing-y')
          document.addEventListener('mousemove', onMove)
          document.addEventListener('mouseup', onUp)
        }
        const composerRef = useRef(null)
        useEffect(() => {
          const node = composerRef.current
          if (!node) return
          node.style.height = 'auto'
          node.style.height = Math.min(120, Math.max(38, node.scrollHeight)) + 'px'
        }, [draft])

        /*
         * 读绑定恢复会话（2026-11-18 重写，修 R10）。
         *
         * 原来这里一进来就 setSessionId('')，造成两个问题：
         *   ① 切板块回来先闪一下「还没建会话」，看着像要重新选
         *   ② 如果读绑定失败（网络抖动/Host 未就绪），sessionId 就永久空了
         *
         * 现在：
         *   · 不清空 —— 保留上一次的 sessionId，读到绑定再覆盖
         *   · 读到空绑定 → 自动建一个并写回绑定（不用用户手动选）
         *   · 读失败 → 保留原值 + 显示错误，绝不清空
         */
        useEffect(() => {
          abortReqRef.current = true
          setSessionId('')
          setTitle('')
          setRunning(false)
          setActivated(false)
          setBusy(false)
          setMessages([])
          setHistoryMore(false)
          setPendingInfo(null)
          setOptimisticUser(null)
          setError('')
          setModelLabel('')
        }, [scopeRoot])

        useEffect(() => {
          let alive = true
          if (scopeRoot === '') {
            setSessHistory([])
            return () => { alive = false }
          }
          void api.loadBindingInfo(scopeRoot).then((info) => {
            if (!alive) return
            const hist = Array.isArray(info.history) ? info.history : []
            setSessHistory(hist)
            const id = info.sessionId
            if (typeof id === 'string' && id !== '') {
              setSessionId(id)
              return
            }
            /* 没绑定（或原会话已在 DSH 归档）：自动建新会话并写回 */
            void (async () => {
              try {
                const created = await api.ensureSession(scopeRoot)
                if (!alive) return
                await api.saveBinding(scopeRoot, created)
                if (!alive) return
                setSessionId(created)
                void refreshBindingHistory(scopeRoot)
              } catch (err) {
                if (!alive) return
                setError(messageOf(err))
              }
            })()
          }).catch((err) => {
            if (alive) setError(messageOf(err))
          })
          return () => {
            alive = false
          }
        }, [api, scopeRoot])

        /*
         * 会话就绪后自动激活（2026-11-18 关键，照抄 ds-bot）。
         *
         * 大王反馈：切到别的板块再回来，必须先点「打开会话」才能对话。
         * 原因是会话的 Agent 处于休眠态 —— prompt 能接受，但回复不会来。
         * ds-bot 每次发消息前都 resolveAgent 一遍，我们在这里做：
         * sessionId 一确定就在后台预热，用户点发送时 Agent 已经活了。
         *
         * 依赖 sessionId，所以「切板块回来」「F5 刷新」「选会话」都会触发。
         */
        useEffect(() => {
          if (sessionId === '') return undefined
          let alive = true
          void api.warmSession(sessionId).then((value) => {
            if (!alive) return
            /* 激活成功后再拉一次历史，确保记录是最新的 */
            if (value && value.activated === true) { setActivated(true); void loadHistory(sessionId) }
          })
          return () => { alive = false }
        }, [api, sessionId])

        // 订阅会话列表：拿 displayTitle 与 running（运行中/空闲）
        // 订阅会话列表：拿 displayTitle 与 running（运行中/空闲）
        useEffect(() => {
          if (sessionId === '') return undefined
          const service = api.sessions()
          if (!service || typeof service.list?.getSnapshot !== 'function') return undefined
          const read = () => {
            const snapshot = service.list.getSnapshot()
            const row = snapshot && snapshot.byId ? snapshot.byId[sessionId] : undefined
            setRunning(row ? row.running === true : false)
            setTitle(row && typeof row.displayTitle === 'string' ? row.displayTitle : '')
          }
          read()
          const stop = typeof service.list.subscribe === 'function' ? service.list.subscribe(read) : undefined
          return () => {
            if (typeof stop === 'function') stop()
          }
        }, [api, sessionId])

        /*
         * 模型列表（2026-11-18 第三次修，找到真因了）。
         *
         * ── 之前的坑 ──
         * 写成「有会话 -> 会话目录 / 没会话 -> 全局 catalog」。
         * 但 loadBinding 现在会自动建会话，于是 sessionId 很快就非空，
         * 一走「有会话」分支就去拿 api.modelDirectory(sessionId) ——
         * 客户端的 sessions 服务没有可用的 list/modelDirectory，
         * 拿不到就 setModels([]) 直接返回，**列表永远是空的**。
         * 而 Host 的 /studio-model-catalog 明明返回 9 组 21 个模型（实测）。
         *
         * ── 现在 ──
         * 全局 catalog 是**主路径**：它不依赖会话，永远能拿到全部模型。
         * 会话目录只在「真能拿到」时用来补当前选中的模型名。
         * 拿不到目录绝不清空列表。
         */
        useEffect(() => {
          let alive = true

          /* ① 主路径：全局 catalog（不依赖会话，一定可用） */
          const loadGlobal = () => {
            void api.modelCatalog().then((value) => {
              if (!alive) return
              const groups = Array.isArray(value.groups) ? value.groups : []
              if (groups.length === 0) return
              setModels(groups)
              const def = value.default
              if (def && typeof def.model === 'string') {
                const flat = groups.reduce((all, g) => all.concat(Array.isArray(g.models) ? g.models : []), [])
                const hit = flat.find((m) => m && m.id === def.model)
                setModelLabel((prev) => (prev !== '' ? prev : (hit && typeof hit.name === 'string' ? hit.name : def.model)))
              }
            }).catch(() => {
              /* 全局都拿不到才真的没救；保持现状不清空 */
            })
          }
          loadGlobal()

          /* ② 有会话时，再尝试用会话目录补「当前选中」的名字 */
          if (sessionId === '') return () => { alive = false }

          const directory = api.modelDirectory(sessionId)
          if (!directory || !directory.store) return () => { alive = false }

          const read = () => {
            if (!alive) return
            let snapshot
            try {
              snapshot = directory.store.getSnapshot()
            } catch {
              return
            }
            const groups = Array.isArray(snapshot && snapshot.groups) ? snapshot.groups : []
            /* 会话目录有数据才覆盖；空的不动全局结果 */
            if (groups.length > 0) setModels(groups)
            const current = snapshot && snapshot.current
            if (current && typeof current.model === 'string') {
              const source = groups.length > 0 ? groups : []
              const flat = source.reduce((all, g) => all.concat(Array.isArray(g.models) ? g.models : []), [])
              const hit = flat.find((m) => m && m.id === current.model)
              const label = hit && typeof hit.name === 'string' ? hit.name : current.model
              if (label !== '') setModelLabel(label)
            }
          }
          read()
          const stop = typeof directory.store.subscribe === 'function' ? directory.store.subscribe(read) : undefined
          if (typeof directory.load === 'function') void directory.load().catch(() => {})
          return () => {
            alive = false
            if (typeof stop === 'function') stop()
          }
        }, [api, sessionId])

        /** 没有会话时点模型：先建/拿会话，再去开菜单 —— 选择是 per-session 的，没会话无处落。 */
        /**
         * 打开模型菜单（2026-11-18 改）。
         *
         * 大王要的顺序：选模型 → 打字 → 发送，会话在后台建。
         *
         * 技术约束：模型目录只能按会话取（directoryFor(sessionId)），
         * 没有全局模型列表 API。所以这里会话没好就先静默补建一次，
         * 不弹窗、不跳转 —— 侧栏挂载时已在预热，通常不用等。
         */
        /**
         * 打开模型菜单（2026-11-18 改，R7）：
         *
         * 不再为了选模型先建会话 —— 没会话时模型列表来自全局 modelCatalog，
         * 已经由上面的 effect 填好了。这里直接开菜单。
         * 选中的模型会先暂存，等发第一条消息时建好会话再落下去。
         */
        const openModels = async () => {
          if (modelOpen) {
            setModelOpen(false)
            return
          }
          if (scopeRoot === '') {
            setError(needScopeMsg())
            return
          }
          setModelOpen(true)
        }

        /**
         * 选模型（2026-11-18 改）。
         *
         * 没会话：先存 pendingModelRef，等建好会话再落下去。
         * 有会话：直接调 Host 的 selectModel。
         */
        const pickModel = async (group, model) => {
          setModelOpen(false)
          if (!group || typeof group.id !== 'string' || !model || typeof model.id !== 'string') return
          const label = typeof model.name === 'string' ? model.name : model.id
          setModelLabel(label)
          if (sessionId === '') {
            pendingModelRef.current = { provider: group.id, model: model.id }
            return
          }
          setModelBusy(true)
          setError('')
          try {
            await api.selectModel(sessionId, group.id, model.id)
          } catch (err) {
            setError(t('assistModelFailed') + messageOf(err))
          } finally {
            setModelBusy(false)
          }
        }

        /*
         * 模型菜单点外面就关（2026-11-18 大王要求）。
         * 原来只有再点一次按钮才关，菜单会一直挂在界面上。
         */
        useEffect(() => {
          if (!modelOpen) return undefined
          const onDown = (event) => {
            const box = modelBoxRef.current
            const node = event.target
            if (box && node && typeof box.contains === 'function' && box.contains(node)) return
            setModelOpen(false)
          }
          const onKey = (event) => { if (event.key === 'Escape') setModelOpen(false) }
          document.addEventListener('mousedown', onDown)
          document.addEventListener('keydown', onKey)
          return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
          }
        }, [modelOpen])

        /* 拉一次技能清单（2026-11-18 只读，失败静默） */
        useEffect(() => {
          let alive = true
          void (async () => {
            try {
              const data = await vaultApiGet('/skills')
              if (!alive) return
              /*
               * 只列 invocation.userInvocable 的技能 ——
               * 这是技能工坊自己的过滤规则（client.js:2355）：
               * 用户在输入框能打 /name 调用的那些。
               * 模型自动但用户不能调的，不在这里列（本面板是用户点名用的）。
               */
              /*
               * 只留 invocation.userInvocable 的技能 —— 技能工坊自己的过滤
               * 规则（client.js:2355）：用户在输入框能打 /name 调用的那些。
               */
              const flat = Array.isArray(data && data.flat) ? data.flat : []
              setSkills(flat.filter((skill) => skill && skill.userInvocable === true))
            } catch {
              /* 读不到就当没有技能，不影响对话 */
            }
          })()
          return () => { alive = false }
        }, [])

        /* 面板用 fixed 定位，开的时候量一下按钮位置（照抄技工坊 2368-2382） */
        useEffect(() => {
          const box = skillBoxRef.current && skillBoxRef.current.firstChild
          if (!box || typeof box.getBoundingClientRect !== 'function') return undefined
          const measure = () => {
            const rect = box.getBoundingClientRect()
            const width = 300
            const below = rect.bottom + 6
            const space = window.innerHeight - below
            const flip = space < 260 && rect.top > 280
            setSkillPlace({
              top: flip ? undefined : below,
              bottom: flip ? window.innerHeight - rect.top + 6 : undefined,
              left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
            })
          }
          measure()
          window.addEventListener('resize', measure)
          window.addEventListener('scroll', measure, true)
          return () => {
            window.removeEventListener('resize', measure)
            window.removeEventListener('scroll', measure, true)
          }
        }, [skillOpen])

        /** 点一个技能：插进草稿最前面并关面板（和技工坊 pick() 一致） */
        const useSkill = (skill) => {
          if (!skill || typeof skill.name !== 'string') return
          setDraft((prev) => draftWithSkill(prev, skill.name))
          setSkillOpen(false)
          setSkillQuery('')
        }

        /** 页脚「管理技能…」：切到技能工坊面板 */
        const openSkillPanel = () => {
          setSkillOpen(false)
          try {
            const layout = props.ctx && typeof props.ctx.get === 'function' ? props.ctx.get('layout') : undefined
            if (layout && typeof layout.selectPanel === 'function') layout.selectPanel('skill-workshop')
          } catch {
            /* 没有面板能力的组合，保持原样 */
          }
        }

        /* 搜索过滤：名称或描述命中（照抄技工坊 2415-2419） */
        const skillNeedle = skillQuery.trim().toLowerCase()
        const visibleSkills = skillNeedle === ''
          ? skills
          : skills.filter((skill) => skill.name.toLowerCase().includes(skillNeedle)
              || String(skill.description).toLowerCase().includes(skillNeedle))

        /* 点外面 / Esc 关闭技能/专属工具面板 */
        useEffect(() => {
          if (!skillOpen && !toolOpen) return undefined
          const onDown = (event) => {
            const node = event.target
            if (skillOpen) {
              const sbox = skillBoxRef.current
              if (!sbox || !node || typeof sbox.contains !== 'function' || !sbox.contains(node)) setSkillOpen(false)
            }
            if (toolOpen) {
              const tbox = toolBoxRef.current
              if (!tbox || !node || typeof tbox.contains !== 'function' || !tbox.contains(node)) setToolOpen(false)
            }
          }
          const onKey = (event) => {
            if (event.key === 'Escape') {
              setSkillOpen(false)
              setToolOpen(false)
            }
          }
          document.addEventListener('mousedown', onDown)
          document.addEventListener('keydown', onKey)
          return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
          }
        }, [skillOpen, toolOpen])

        /** 选中主控专属技能：以 /技能名 快捷方式填入输入框并聚焦，不自动发送（与斜杠调用完全一致）。 */
        const insertLeadSkill = (skillName) => {
          const name = typeof skillName === 'string' ? skillName.trim() : ''
          if (name === '') return
          setDraft((prev) => draftWithSkill(prev, name))
          setToolOpen(false)
          requestAnimationFrame(() => {
            const el = composerRef.current
            if (!el) return
            el.focus()
            try {
              const end = el.value.length
              el.setSelectionRange(end, end)
            } catch { /* ignore */ }
          })
        }

        /** 拉一次聊天记录与运行中进度。 */
        const loadHistory = async (id) => {
          if (typeof id !== 'string' || id === '') {
            setMessages([])
            setHistoryMore(false)
            setPendingInfo(null)
            return
          }
          setHistoryLoading(true)
          try {
            const data = await vaultApiGet('/ai-history?session=' + encodeURIComponent(id) + '&limit=80')
            const rows = Array.isArray(data.messages) ? data.messages : []
            setMessages(rows)
            setHistoryMore(data.more === true)
            setPendingInfo(data && data.pending ? data.pending : null)
          } catch {
            setMessages([])
            setHistoryMore(false)
            setPendingInfo(null)
          } finally {
            setHistoryLoading(false)
          }
        }

        /** 读一次聊天记录并返回 { messages, pending }。 */
        const loadRows = async (id) => {
          if (typeof id !== 'string' || id === '') return { messages: [], pending: null }
          try {
            const data = await vaultApiGet('/ai-history?session=' + encodeURIComponent(id) + '&limit=80')
            return {
              messages: Array.isArray(data && data.messages) ? data.messages : [],
              pending: data && data.pending ? data.pending : null,
            }
          } catch {
            return { messages: [], pending: null }
          }
        }

        /* 会话变了就重拉记录 */
        useEffect(() => {
          void loadHistory(sessionId)
        }, [sessionId])

        /*
         * 会话预热（2026-11-18）：
         * 侧栏一挂载就在后台把会话建好，
         * 这样点模型、发第一句都不用再等 —— 用户感觉是「直接就能用」。
         * 只建一次；失败就等用户操作时再试，不打扰。
         */
        /* 会话已由上方 loadBindingInfo effect 统一恢复或创建，避免双并发竞态建出两个会话 */
        useEffect(() => {
          if (scopeRoot !== '' && sessionId !== '') warmScopeRef.current = scopeRoot
        }, [scopeRoot, sessionId])

        /* 新消息或思考状态变化时滚到底 */
        useEffect(() => {
          const node = msgListRef.current
          if (node) node.scrollTop = node.scrollHeight
        }, [messages, optimisticUser, pendingInfo, busy])

        /**
         * 发一条消息，并**自动等回复**（2026-11-18 修）。
         *
         * 之前的 bug：发完只调一次 loadHistory，那时助手还没回复，
         * 界面上永远只有自己那句 —— 必须切走再切回才看到回复。
         *
         * 现在：发完轮询，出现新的 assistant 消息就停（最长 3 分钟）。
         * 轮询期间 busy=true，输入框禁用，用户知道在等。
         */
        /**
         * 发一条消息，并自动等回复（2026-11-18）。
         *
         * ⚠️ 两段 try 分开：
         *   · 发送段出错 -> 「发送失败：xxx」
         *   · 等待段出错 -> 静默（消息已经发出去了，不该谎报发送失败）
         *
         * 大王反馈过：「每次都弹 sleepMs is not defined，但发送是成功的，也有回复」
         * —— 就是一段 try 把轮询里的代码 bug 误报成了发送失败。
         */
        const send = async (overrideText) => {
          const raw = (typeof overrideText === 'string' ? overrideText : draft).trim()
          if (raw === '' || busy || scopeBlocked) return
          const knownNames = new Set(skills.map((skill) => skill.name))
          const usedSkills = []
          const bodyText = raw.replace(/(^|\s)\/([A-Za-z0-9][A-Za-z0-9._-]*)/g, (whole, lead, name) => {
            if (!knownNames.has(name)) return whole
            if (usedSkills.indexOf(name) < 0) usedSkills.push(name)
            return lead
          }).trim()
          const text = usedSkills.length === 0
            ? raw
            : '【先加载这些技能再回答：' + usedSkills.join('、') + '】\n' + bodyText
          const sendContext = typeof props.getContext === 'function' ? props.getContext() : null

          abortReqRef.current = false
          const myPollToken = ++pollTokenRef.current
          setBusy(true)
          setError('')
          setActivated(true)
          setOptimisticUser({ role: 'user', text: raw })
          setPendingInfo({ active: true, phase: 'thinking', toolName: '', reasoning: '' })
          if (typeof overrideText !== 'string') setDraft('')

          let id = sessionId
          /* ── 第一段：发送（出错才算发送失败） ── */
          try {
            if (!api.hasSessionService()) throw new Error('no-session-service')
            id = await api.sendText(scopeRoot, id, text, { board: boardKey, context: sendContext })
            if (id !== sessionId) {
              setSessionId(id)
              await api.saveBinding(scopeRoot, id)
            }
          } catch (err) {
            const errMsg = messageOf(err)
            setError(errMsg === 'no-workspace'
              ? needScopeMsg()
              : errMsg === 'no-session-service' || errMsg === 'no-conversation-service'
                ? t('assistNoService')
                : t('assistSendFailed') + errMsg)
            setOptimisticUser(null)
            setPendingInfo(null)
            setBusy(false)
            return
          }
          /* ── 第二段：等回复 + 实时刷新思考/工具进度 ── */
          try {
            const first = await loadRows(id)
            setMessages(first.messages)
            if (first.pending) setPendingInfo(first.pending)
            const before = first.messages.filter((m) => m && m.role === 'assistant').length
            let waited = 0
            const STEP = 750
            const LIMIT = 180000
            while (waited < LIMIT) {
              if (abortReqRef.current || pollTokenRef.current !== myPollToken) break
              await sleepMs(STEP)
              if (abortReqRef.current || pollTokenRef.current !== myPollToken) break
              waited += STEP
              const got = await loadRows(id)
              if (pollTokenRef.current !== myPollToken) break
              setMessages(got.messages)
              setPendingInfo(got.pending)
              const lastMsg = got.messages.length > 0 ? got.messages[got.messages.length - 1] : null
              if (lastMsg && lastMsg.role === 'user' && lastMsg.text === raw) setOptimisticUser(null)
              const now = got.messages.filter((m) => m && m.role === 'assistant').length
              if (now > before && !got.pending) break
              if (now > before) {
                const st = await api.sessionState(id)
                if (st && (st.active || st.running)) setActivated(true)
                if (st && st.running !== true) break
              }
            }
          } catch {
            /* 消息已经发出去了；这里失败只是刷新不到，不影响发送结果 */
          } finally {
            if (pollTokenRef.current === myPollToken) {
              setOptimisticUser(null)
              setPendingInfo(null)
              setBusy(false)
              if (id) void loadHistory(id)
              if (typeof props.onTurnEnd === 'function') props.onTurnEnd()
            }
          }
        }

        /**
         * 建一个新会话（2026-11-18 会话区常驻配套）。
         *
         * 两种入口都用它：
         *   · 没会话时点「新建会话」
         *   · 有会话时点「换一个新会话」（先解绑再建）
         * 建完自动拉聊天记录。
         */
        useEffect(() => {
          if (props.actionRef && typeof props.actionRef === 'object') {
            props.actionRef.current = {
              send: (overrideText) => send(overrideText),
              fill: (promptText) => {
                const text = typeof promptText === 'string' ? promptText.trim() : ''
                if (text === '') return
                setCollapsed(false)
                setChatFolded(false)
                setDraft((prev) => (prev.trim() === '' ? text : text + '\n' + prev))
                requestAnimationFrame(() => {
                  requestAnimationFrame(() => {
                    const el = composerRef.current
                    if (!el) return
                    el.focus()
                    try { const end = el.value.length; el.setSelectionRange(end, end) } catch {}
                  })
                })
              },
              getSessionId: () => sessionId,
              isBusy: () => busy,
            }
          }
        })
        useEffect(() => {
          if (typeof props.onStatusChange === 'function') {
            props.onStatusChange({ sessionId, busy, running, activated, pendingInfo })
          }
        }, [sessionId, busy, running, activated, pendingInfo])

        const abortCurrent = async () => {
          if (aborting || sessionId === '') return
          abortReqRef.current = true
          setAborting(true)
          setError('')
          try {
            await api.abortSession(sessionId)
            setRunning(false)
            setBusy(false)
            setPendingInfo(null)
            setOptimisticUser(null)
            void loadHistory(sessionId)
          } catch (err) {
            setError(t('assistAbortFailed') + messageOf(err))
          } finally {
            setAborting(false)
          }
        }

        const ensureSessionNow = async () => {
          if (sessionBusy) return
          pollTokenRef.current += 1
          abortReqRef.current = true
          setBusy(false)
          setPendingInfo(null)
          setOptimisticUser(null)
          if (scopeRoot === '') {
            setError(needScopeMsg())
            return
          }
          setSessionBusy(true)
          setError('')
          try {
            /* 已有会话：先解绑（历史仍保留，随时可切回），再建带标题的新会话 */
            if (sessionId !== '') await api.unbind(scopeRoot)
            const id = await api.ensureSession(scopeRoot)
            await api.saveBinding(scopeRoot, id)
            setSessionId(id)
            setRunning(false)
            void refreshBindingHistory(scopeRoot)
            await loadHistory(id)
          } catch (err) {
            const raw = messageOf(err)
            setError(raw === 'no-session-service' ? t('assistNoService') : t('assistSendFailed') + raw)
          } finally {
            setSessionBusy(false)
          }
        }

        /** 切换并重新绑定到历史会话（找回旧会话）。 */
        const switchToHistorySession = async (item) => {
          if (!item || typeof item.sessionId !== 'string' || item.sessionId === '' || sessionBusy) return
          if (item.sessionId === sessionId) { setSessMenuOpen(false); return }
          pollTokenRef.current += 1
          abortReqRef.current = true
          setBusy(false)
          setPendingInfo(null)
          setOptimisticUser(null)
          setSessionBusy(true)
          setSessMenuOpen(false)
          setConfirmSess('')
          setError('')
          try {
            await api.saveBinding(scopeRoot, item.sessionId, item.title || '')
            setSessionId(item.sessionId)
            setRunning(false)
            void refreshBindingHistory(scopeRoot)
            await loadHistory(item.sessionId)
          } catch (err) {
            setError(t('assistSendFailed') + messageOf(err))
          } finally {
            setSessionBusy(false)
          }
        }

        /**
         * 删除当前会话（2026-11-18 大王要求）。
         *
         * 做三件事：
         *   ① Host 侧 dispose 那个 Agent（释放内存、停止运行）
         *   ② 清掉绑定 —— 「绑定失效是 bug」，不清的话下次打开还指向死会话
         *   ③ 本地清空 sessionId / 聊天记录
         *
         * 注意：DSH 里的会话日志本身不会被删（那是 DSH 自己的资产），
         *      只是助手不再使用它。要彻底删请去 DSH 会话面板操作。
         */
        /**
         * 归档当前会话（2026-11-18 正名）。
         *
         * ⚠️ 名字叫 deleteSession（历史原因，不改以免动一堆断言），
         * 但实际做的是**归档**，不是删除：
         *   · Host 调 workspaceRegistry.archiveSession()
         *   · 会话日志原样留在磁盘（sessions/<工作区>/<id>/session.v4.jsonl.zstd）
         *   · DSH 的 unarchiveSession() 能恢复到原来的位置
         *   · 同时清掉本插件的绑定表，让助手不再指向它
         * 按钮文案已改成「归档会话」，和真实语义一致。
         */
        const deleteSession = async () => {
          if (deletingSess) return
          if (scopeRoot === '') return
          pollTokenRef.current += 1
          abortReqRef.current = true
          setBusy(false)
          setPendingInfo(null)
          setOptimisticUser(null)
          setDeletingSess(true)
          setError('')
          try {
            await vaultApiPost('/studio-session-close', { key: scopeRoot, sessionId, root: unscope(scopeRoot) })
          } catch {
            /* Host 侧关不掉也继续清本地，别卡住界面 */
          }
          setSessionId('')
          setTitle('')
          setRunning(false)
          setActivated(false)
          setMessages([])
          setHistoryMore(false)
          setModelLabel('')
          setModels([])
          setDeletingSess(false)
        }

        const statusText = sessionId === '' ? t('assistUnbound') : busy || running ? t('assistRunning') : t('assistIdle')
        const tasks = Array.isArray(props.tasks) ? props.tasks : []

        /* 收起时：只剩一条窄边，点它展开（2026-11-18） */
        if (collapsed) {
          return h(
            'button',
            {
              type: 'button',
              className: 'cb-aside-rail',
              title: t('assistExpand'),
              'aria-label': t('assistExpand'),
              onClick: () => setCollapsed(false),
            },
            /* 2026-11-24 大王要求：收起后的窄条也照素材区左栏那颗（panelLeft 图标） */
            h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' }),
            h('span', { className: 'cb-aside-rail-t' }, t(props.titleKey)),
          )
        }

        /*
         * 助手标题行（2026-11-24 大王要求「把写作助手和文案助手的标题也移下去」）：
         * 抽成变量，因为它现在挂在两处之一 ——
         *   有章节目录（文案区 / 写作区）→ 挪到隔离线下面，当「下半区」的标题；
         *   没有目录（素材区）→ 仍在最上面，行为与以前完全一致。
         * 「空闲 / 运行中」那颗状态胶囊就在这行里，跟着一起走。
         */
        /*
         * 收起侧边栏按钮（2026-11-24 大王要求：照素材区左栏那颗做）。
         * .cb-fold 是素材区在用的小按钮：20×20、透明底、panelLeft 图标、贴行尾。
         * 造两遍是因为要放到两处之一：
         *   有章节目录（文案区 / 写作区）→ 放进「章节」那一行的行尾（大王 m17329）；
         *   没有目录（素材区）→ 仍旧在助手标题行行尾。
         * extra 是位置类（.cb-aside-fold / .cb-outline-fold），只负责 margin。
         */
        const foldButton = (extra) => h('button', {
          type: 'button',
          className: 'cb-fold ' + extra,
          title: t('assistCollapse'),
          'aria-label': t('assistCollapse'),
          onClick: () => setCollapsed(true),
        }, h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' }));

        /* 这条右栏是不是「上目录 + 下助手」两段形态（2026-11-25） */
        const split = props.outline !== undefined && props.outline !== null

        const asideHead = h('div', { className: 'cb-aside-h' },
          h('span', { className: 'cb-aside-ic' }, h(CbIcon, { name: 'sparkle', small: true })),
          h('span', null, t(props.titleKey)),
          h('span', { className: 'cb-status', title: presetFallback ? t('assistPresetFallback') : undefined },
            h('i', { className: 'cb-status-dot', 'data-running': busy || running ? 'true' : 'false' }),
            statusText),
          /*
           * 合并后的「会话 ▾」精致胶囊下拉（2026-11-26 方案 4A）：
           * 收纳「打开完整会话」与「新建会话（带二次确认）」，标题行与输入行同时清爽。
           */
          split
            ? h('button', {
              type: 'button',
              className: 'cb-toc-btn',
              'data-active': !outlineFolded ? 'true' : 'false',
              title: outlineFolded ? '展开文档目录' : '收起文档目录',
              onClick: () => setOutlineFolded((f) => !f),
            },
              h(BoardIcon, { name: 'listTree', className: 'wb-ic-xs' }),
              h('span', null, t('tocPanel')),
              outlineCount > 0 ? h('span', { className: 'cb-toc-cnt' }, String(outlineCount)) : null,
            )
            : null,
          h('div', { className: 'cb-sess-wrap', ref: sessBoxRef },
            h('button', {
              type: 'button',
              className: 'cb-sess-trigger',
              'data-open': sessMenuOpen ? 'true' : 'false',
              disabled: sessionBusy,
              title: t('assistSessionMenu'),
              'aria-haspopup': 'menu',
              'aria-expanded': sessMenuOpen ? 'true' : 'false',
              onClick: () => {
                setConfirmSess('')
                setSessMenuOpen((open) => {
                  const next = !open
                  if (next) {
                    void refreshBindingHistory(scopeRoot).then((info) => {
                      if (info && info.sessionId === '' && sessionId !== '') {
                        setSessionId('')
                        setMessages([])
                      }
                    })
                  }
                  return next
                })
              },
            },
              h(BoardIcon, { name: 'chat', className: 'wb-ic-xs' }),
              h('span', null, t('assistSessionMenu')),
              h('span', { className: 'cb-sess-caret' }, '▾'),
            ),
            sessMenuOpen
              ? h('div', { className: 'cb-sess-menu', role: 'menu' },
                h('button', {
                  type: 'button',
                  className: 'cb-sess-mitem',
                  role: 'menuitem',
                  disabled: sessionId === '',
                  onClick: () => {
                    setSessMenuOpen(false)
                    setConfirmSess('')
                    if (sessionId !== '') api.openSession(sessionId)
                  },
                },
                  h(BoardIcon, { name: 'externalLink', className: 'wb-ic-xs' }),
                  h('span', null, t('assistOpenFull')),
                ),
                h('i', { className: 'vp-ctxmenu-sep' }),
                h('button', {
                  type: 'button',
                  className: confirmSess === 'new' ? 'cb-sess-mitem cb-sess-mitem-confirm' : 'cb-sess-mitem',
                  role: 'menuitem',
                  disabled: sessionBusy,
                  onClick: () => {
                    if (confirmSess !== 'new') { askConfirm('new'); return }
                    setConfirmSess('')
                    setSessMenuOpen(false)
                    void ensureSessionNow()
                  },
                },
                  h(BoardIcon, { name: 'plus', className: 'wb-ic-xs' }),
                  h('span', null, confirmSess === 'new' ? t('assistConfirmNew') : t('assistCreateSession')),
                ),
                (() => {
                  const activeHistory = sessHistory.filter((item) => item && item.archived !== true)
                  if (activeHistory.length === 0) return null
                  const fmtTime = (ts) => {
                    if (!ts) return ''
                    const d = new Date(ts)
                    const mm = String(d.getMonth() + 1).padStart(2, '0')
                    const dd = String(d.getDate()).padStart(2, '0')
                    const hh = String(d.getHours()).padStart(2, '0')
                    const mi = String(d.getMinutes()).padStart(2, '0')
                    return `${mm}-${dd} ${hh}:${mi}`
                  }
                  return h(Fragment, null,
                    h('i', { className: 'vp-ctxmenu-sep' }),
                    h('div', { className: 'cb-sess-sec' }, t('assistHistoryLabel')),
                    h('div', { className: 'cb-sess-hlist' },
                      activeHistory.map((item) => {
                        const isCur = item.sessionId === sessionId
                        const label = item.title || item.sessionId.slice(0, 8)
                        const ts = fmtTime(item.lastUsedAt || item.createdAt)
                        return h('button', {
                          key: item.sessionId,
                          type: 'button',
                          role: 'menuitem',
                          className: isCur ? 'cb-sess-mitem cb-sess-mitem-cur' : 'cb-sess-mitem',
                          title: item.sessionId,
                          onClick: () => void switchToHistorySession(item),
                        },
                          h('span', { className: 'cb-sess-htitle' }, label),
                          h('span', { className: 'cb-sess-hmeta' }, isCur ? t('assistHistoryCurrent') : ts),
                        )
                      }),
                    ),
                  )
                })(),
              )
              : null,
          ),
          /*
           * 助手这一段的单段收起（2026-11-25 大王要求「往下收」）：
           * 点一下把聊天区 / 输入框 / 会话按钮全部收掉，只留这一行标题；
           * 目录那段自动占满整栏。再点一下恢复。
           */
          split
            ? h('button', {
              type: 'button',
              className: 'cb-fold cb-aside-toggle',
              title: chatFolded ? t('assistUnfold') : t('assistFold'),
              'aria-label': chatFolded ? t('assistUnfold') : t('assistFold'),
              'aria-expanded': chatFolded ? 'false' : 'true',
              onClick: () => setChatFolded((folded) => !folded),
            }, h(BoardIcon, { name: chatFolded ? 'chevronUp' : 'chevronDown', className: 'wb-ic' }))
            : null,
          /* 目录收起时把侧边栏折叠按钮放到助手标题行，确保随时可收起右栏。 */
          (split && !outlineFolded) ? null : foldButton('cb-aside-fold'));

        /*
         * 章节目录节点（2026-11-24 大王定案方案 B：右栏上下分区，上目录、下助手）。
         * props.outline 是函数 (fold) => 节点：板块拼目录时把「收起侧边栏」那颗按钮
         * 顺手放进章节行行尾（大王 m17329 要求按钮做到章节那一行）。
         * 兼容旧写法：直接给节点也行，那就没有收起按钮。
         */
        const outlineNode = props.outline === undefined || props.outline === null
          ? null
          : (typeof props.outline === 'function'
            ? props.outline({
              fold: foldButton('cb-outline-fold'),
              folded: outlineFolded,
              onToggle: () => setOutlineFolded((folded) => !folded),
              height: chatFolded ? undefined : outlineH,
            })
            : props.outline);

        /*
         * data-split：这条右栏是不是「上目录 + 下助手」两段的形态。
         * 只有它才画左边缘的品牌色条（2026-11-25 大王要的色条）；
         * 素材区是纯助手栏，不打标记、保持原样。
         */
        return h('aside', { className: 'cb-aside', 'data-collapsed': 'false', 'data-split': split ? 'true' : 'false', 'data-chat-folded': chatFolded ? 'true' : 'false', style: props.style },
          /*
           * 标题行：没有章节目录的板块（素材区）在这里显示；
           * 有目录的板块（文案区 / 写作区）标题行挪到隔离线下面去了，这块留空。
           */
          props.outline !== undefined && props.outline !== null ? null : asideHead,
          tasks.length > 0
            ? h('div', { className: 'cb-task-card' },
              tasks.map((task, index) =>
                h('div', { key: index, className: 'cb-task', 'data-done': task.state === 'done' },
                  h(CbIcon, { name: 'checkCircle', small: true }),
                  h('span', null, t(task.key)))))
            : null,
          /* 目录自动收起时隐藏目录块与分隔线，让助手占满整栏高度；展开时显示上目录 + 下助手 */
          outlineFolded ? null : outlineNode,
          (props.outline !== undefined && props.outline !== null && !outlineFolded)
            ? h('div', {
              className: !chatFolded ? 'cb-aside-sep cb-aside-sep-drag' : 'cb-aside-sep',
              title: !chatFolded ? '拖动调整目录与助手高度' : undefined,
              onMouseDown: !chatFolded ? onOutlineResize : undefined,
            })
            : null,
          /*
           * 下半区（助手）标题行：有目录时落在隔离线下面，
           * 于是右栏读起来是「上面一块章节、下面一块助手」，每块都有自己的标题；
           * 「空闲 / 运行中」胶囊也跟着标题下来（大王 2026-11-24 要求）。
           */
          props.outline !== undefined && props.outline !== null ? asideHead : null,
          /* 助手这段被单独收起时，聊天区 / 输入框 / 会话按钮全部不渲染 */
          chatFolded ? null : (error !== '' ? h('div', { className: 'cb-aside-err' }, error) : null),
          /*
           * 聊天记录区（2026-11-18 大王要求）：
           * 原来右栏只有「会话 / 输入框」两块，看不到聊了什么。
           * 现在把 user / assistant 消息按时间铺出来，可滚动。
           */
          chatFolded ? null : h('div', { className: 'cb-chat', ref: msgListRef },
            historyLoading && messages.length === 0 && !optimisticUser
              ? h('div', { className: 'cb-chat-hint' }, t('assistHistoryLoading'))
              : null,
            !historyLoading && messages.length === 0 && !optimisticUser && !(busy || running)
              ? h('div', { className: 'cb-chat-empty' },
                h(CbIcon, { name: 'sparkle', small: true }),
                h('span', null, scopeBlocked ? t('assistNeedProject') : t('assistHistoryEmpty')))
              : null,
            historyMore ? h('div', { className: 'cb-chat-hint' }, t('assistHistoryMore')) : null,
            messages.map((msg, index) =>
              h(
                'div',
                {
                  key: 'm-' + (msg.seq !== undefined ? msg.seq : index),
                  className: msg.role === 'user' ? 'cb-msg cb-msg-user' : 'cb-msg cb-msg-ai',
                },
                h('div', { className: 'cb-msg-who' }, msg.role === 'user' ? t('assistYou') : t('assistAi')),
                msg.role === 'assistant'
                  ? h('div', { className: 'cb-msg-text cb-msg-md' }, renderVaultMarkdown(msg.text, () => null))
                  : h('div', { className: 'cb-msg-text' }, msg.text),
                msg.role === 'assistant'
                  ? h(
                    'div',
                    { className: 'cb-msg-actions' },
                    typeof props.onApplyText === 'function'
                      ? h('button', {
                        key: 'app',
                        type: 'button',
                        className: 'cb-msg-act',
                        disabled: props.canApply !== true,
                        title: props.canApply === true ? t('assistApplyAppendTip') : t('assistApplyNoDocTip'),
                        onClick: () => props.onApplyText('append', msg.text),
                      }, t('assistApplyAppend'))
                      : null,
                    h('button', {
                      key: 'cp',
                      type: 'button',
                      className: 'cb-msg-act',
                      title: t('assistCopyTip'),
                      onClick: () => {
                        void writeClipboard(msg.text).then((ok) => {
                          if (!ok) return
                          setCopiedIdx(index)
                          setTimeout(() => setCopiedIdx((cur) => (cur === index ? -1 : cur)), 1400)
                        })
                      },
                    }, copiedIdx === index ? t('assistApplyCopied') : t('copy')),
                  )
                  : null,
              ),
            ),
            optimisticUser
              ? h('div', { className: 'cb-msg cb-msg-user cb-msg-opt' },
                h('div', { className: 'cb-msg-who' }, t('assistYou')),
                h('div', { className: 'cb-msg-text' }, optimisticUser.text))
              : null,
            (busy || running || (pendingInfo && pendingInfo.active))
              ? h('div', { className: 'cb-msg cb-msg-ai cb-msg-thinking' },
                h('div', { className: 'cb-msg-who' }, t('assistAi')),
                h('div', { className: 'cb-msg-text cb-thinking-box' },
                  h('div', { className: 'cb-thinking-row' },
                    h('span', { className: 'cb-thinking-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
                    h('span', { className: 'cb-thinking-label' },
                      pendingInfo && pendingInfo.phase === 'tool' && pendingInfo.toolName
                        ? t('assistToolRunning') + pendingInfo.toolName
                        : pendingInfo && pendingInfo.phase === 'writing'
                          ? t('assistWriting')
                          : t('assistThinking')),
                  ),
                  pendingInfo && pendingInfo.reasoning
                    ? h('div', { className: 'cb-thinking-reason' }, pendingInfo.reasoning)
                    : null,
                ))
              : null,
          ),
          chatFolded || props.activeRef === undefined
            ? null
            : (() => {
              const refInfo = props.activeRef
              const hasRef = refInfo && typeof refInfo.label === 'string' && refInfo.label !== ''
              const prefix = refInfo && refInfo.projectOnly ? t('assistCtxProjectOnly') : t('assistCtxCurrent')
              return h(
                'div',
                {
                  className: 'cb-ctx-bar',
                  'data-empty': hasRef ? 'false' : 'true',
                  title: hasRef ? (refInfo.path || refInfo.label) : t('assistCtxNone'),
                },
                h(BoardIcon, { name: hasRef && refInfo.projectOnly ? 'bookOpen' : 'fileText', className: 'wb-ic-xs cb-ctx-ic' }),
                hasRef
                  ? h(
                    'span',
                    { className: 'cb-ctx-text' },
                    prefix,
                    refInfo.kind ? '[' + refInfo.kind + '] ' : '',
                    h('b', null, refInfo.label),
                    typeof refInfo.words === 'number' ? ' · ' + refInfo.words + '字' : '',
                  )
                  : h('span', { className: 'cb-ctx-text' }, t('assistCtxNone')),
                hasRef && refInfo.dirty ? h('span', { className: 'cb-ctx-dirty' }, t('assistCtxDirty')) : null,
              )
            })(),
          chatFolded ? null : h('div', { className: 'cb-input' },
            h('textarea', {
              ref: composerRef,
              className: 'cb-input-area',
              rows: 2,
              value: draft,
              placeholder: scopeBlocked ? t('assistNeedProject') : t(props.placeholderKey),
              disabled: busy || scopeBlocked,
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                  event.preventDefault()
                  void send()
                }
              },
            }),
            h('div', { className: 'cb-input-bar' },
              h('div', { className: 'cb-input-tools' },
                h(
                  'div',
                  { className: 'cb-model', ref: modelBoxRef },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'cb-model-btn',
                      'data-open': modelOpen ? 'true' : 'false',
                      title: t('assistModel'),
                      disabled: modelBusy,
                      onClick: () => void openModels(),
                    },
                    h('span', { className: 'cb-model-txt' }, modelLabel !== '' ? modelLabel : t('assistModelPick')),
                    h('span', { className: 'cb-model-caret' }, modelBusy ? '·' : '▾'),
                  ),
                  modelOpen
                    ? h(
                      'div',
                      { className: 'cb-model-menu' },
                      models.length === 0
                        ? h('div', { className: 'cb-model-empty' }, t('assistModelEmpty'))
                        : models.map((group, gi) =>
                          h(
                            'div',
                            { key: gi, className: 'cb-model-group' },
                            h('div', { className: 'cb-model-gh' }, group.name),
                            (Array.isArray(group.models) ? group.models : []).map((model, mi) =>
                              h(
                                'button',
                                {
                                  key: mi,
                                  type: 'button',
                                  className: 'cb-model-item',
                                  onClick: () => void pickModel(group, model),
                                },
                                model.name,
                              ),
                            ),
                          ),
                        ),
                    )
                    : null,
                ),
                (boardKey !== 'copy' && boardKey !== 'write' && props.hideSkillPicker !== true)
                  ? h(
                  'div',
                  { className: 'cb-skill', ref: skillBoxRef },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'cb-skill-btn',
                      'aria-label': t('assistSkill'),
                      title: t('assistSkill'),
                      'aria-haspopup': 'dialog',
                      'aria-expanded': skillOpen ? 'true' : 'false',
                      disabled: busy,
                      onMouseDown: (event) => event.preventDefault(),
                      onClick: () => setSkillOpen((open) => !open),
                    },
                    h('svg', {
                      viewBox: '0 0 16 16',
                      width: 14,
                      height: 14,
                      fill: 'none',
                      'aria-hidden': 'true',
                    },
                      h('path', {
                        d: 'M8 1.9l1.75 3.55 3.9.57-2.82 2.75.66 3.89L8 10.83l-3.49 1.83.66-3.89L2.35 6.02l3.9-.57L8 1.9Z',
                        stroke: 'currentColor',
                        strokeWidth: 1.2,
                        strokeLinejoin: 'round',
                      }),
                    ),
                  ),
                  skillOpen
                    ? h(
                      'div',
                      {
                        className: 'cb-skill-picker',
                        role: 'dialog',
                        'aria-label': t('assistSkill'),
                        style: skillPlace === null
                          ? { position: 'fixed', visibility: 'hidden', top: '0px', left: '0px', width: '300px' }
                          : {
                            position: 'fixed',
                            top: skillPlace.top === undefined ? undefined : skillPlace.top + 'px',
                            bottom: skillPlace.bottom === undefined ? undefined : skillPlace.bottom + 'px',
                            left: skillPlace.left + 'px',
                            width: '300px',
                          },
                      },
                      h('header', { className: 'cb-skill-head' },
                        h('input', {
                          type: 'search',
                          className: 'cb-skill-search',
                          value: skillQuery,
                          autoFocus: true,
                          placeholder: t('assistSkillSearch'),
                          'aria-label': t('assistSkillSearch'),
                          onChange: (event) => setSkillQuery(event.target.value),
                          onKeyDown: (event) => {
                            if (event.key === 'Enter' && visibleSkills.length > 0) useSkill(visibleSkills[0])
                          },
                        }),
                      ),
                      skills.length === 0
                        ? h('p', { className: 'cb-skill-note' }, t('assistSkillEmpty'))
                        : visibleSkills.length === 0
                          ? h('p', { className: 'cb-skill-note' }, t('assistSkillNoMatch'))
                          : h('ul', { className: 'cb-skill-list' }, visibleSkills.map((skill) =>
                            h('li', { key: skill.key },
                              h('button', {
                                type: 'button',
                                className: 'cb-skill-item',
                                onClick: () => useSkill(skill),
                              },
                                h('strong', null, skill.name),
                                h('small', null, skill.description),
                              ),
                            ),
                          )),
                      h('footer', { className: 'cb-skill-foot' },
                        h('button', {
                          type: 'button',
                          className: 'cb-skill-link',
                          onClick: openSkillPanel,
                        }, t('assistSkillManage')),
                      ),
                    )
                    : null,
                )
                  : null,
                (() => {
                  const hasTools = leadSkills.length > 0
                  return h(
                    'div',
                    { className: 'cb-ptool', ref: toolBoxRef },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'cb-ptool-btn',
                        title: hasTools ? t('assistPresetToolsHint') : t('assistPresetToolsEmpty'),
                        'aria-label': t('assistPresetTools'),
                        'aria-haspopup': 'menu',
                        'aria-expanded': toolOpen ? 'true' : 'false',
                        disabled: !hasTools || busy || scopeBlocked,
                        onMouseDown: (event) => event.preventDefault(),
                        onClick: () => {
                          if (!hasTools) return
                          setSkillOpen(false)
                          setToolOpen((open) => {
                            const next = !open
                            if (next) void loadLeadSkills()
                            return next
                          })
                        },
                      },
                      h(CbIcon, { name: 'sparkle', small: true }),
                      h('span', null, t('assistPresetTools')),
                    ),
                    toolOpen && hasTools
                      ? h(
                        'div',
                        { className: 'cb-ptool-menu', role: 'menu' },
                        leadSkills.map((sk) => h(
                          'button',
                          {
                            key: sk.name,
                            type: 'button',
                            role: 'menuitem',
                            className: 'cb-ptool-item',
                            title: '/' + sk.name + (sk.desc ? ' — ' + sk.desc : ''),
                            onClick: () => insertLeadSkill(sk.name),
                          },
                          h('div', { className: 'cb-ptool-head' },
                            h('strong', null, sk.cnTitle || sk.name),
                            h('code', { className: 'cb-ptool-skill' }, '/' + sk.name),
                          ),
                          sk.desc ? h('small', null, sk.desc) : null,
                        )),
                      )
                      : null,
                  )
                })(),
              ),
              (busy || running)
                ? h('button', {
                  type: 'button',
                  className: 'cb-send cb-stop',
                  title: t('assistAbort'),
                  'aria-label': t('assistAbort'),
                  disabled: aborting || sessionId === '',
                  onClick: () => void abortCurrent(),
                }, h('span', { className: 'cb-stop-sq', 'aria-hidden': 'true' }))
                : h('button', {
                  type: 'button',
                  className: 'cb-send',
                  title: t('assistSend'),
                  disabled: scopeBlocked || draft.trim() === '',
                  onClick: () => void send(),
                }, h(CbIcon, { name: 'arrowUp', small: true })),
            ),
          ),
      )
      }

      // ── 文案台：接真实数据（2026-11-17）────────────────────────────────
      //
      // 左栏读 文案\ 下的真实 md（Host /copy-list），中栏可读可编、
      // 工具条 9 个按钮全部落地。右栏助手沿用 BoardAssistant，一行没动。
      //
      // 三条与素材库一致的底线（照抄 t3 契约 §4.3，破坏会毁全库）：
      //   1. 磁盘只存 md 原文，编辑器是 contenteditable + 纯文本，
      //      **绝不做 md↔HTML 转换**（会毁掉全库搜索、复制全文与既有文件）
      //   2. 格式按钮往纯文本里插 markdown 标记（**粗** / ## / - / >），不是富文本
      //   3. 粘贴一律降级为纯文本

      /** 状态值 → 显示文案的键。Host 的副本只回中文值，这里映射一次。 */
      const COPY_STATUS_KEY = {
        '草稿': 'copyStatusDraft',
        '进行中': 'copyStatusDoing',
        '待发布': 'copyStatusReady',
        '已发布': 'copyStatusDone',
        '归档': 'copyStatusArchived',
      }

    /**
     * 把 markdown 原文切成段落块（2026-11-18 收敛）。
     *
     * 文案台和写作台原来各有一套（copyBlocksOf / writeBlocksOf），
     * 只差一条规则：写作台把「三个分隔线」当成场景切换（sep）。
     * 现在合成一个，用 scenes 参数控制 ——
     * 以后改解析规则只改这一处，不会出现两边不一致。
     *
     * @param text    markdown 原文
     * @param scenes  true = 识别「---」为场景分隔
     */
    function blocksOf(text, scenes) {
      const out = []
      const rows = String(text).replaceAll('\r\n', '\n').split('\n')
      for (const row of rows) {
        const line = row.trimEnd()
        if (line.trim() === '') continue
        /* 一至六级标题（2026-11-26：Obsidian 式多级标题） */
        const hMatch = /^\s{0,3}(#{1,6})\s+(.+)$/.exec(line)
        if (hMatch) {
          const level = hMatch[1].length
          out.push({ t: 'h' + level, level, text: hMatch[2].replace(/\s+#+\s*$/, '').trim() })
          continue
        }
        /* 引用 */
        if (/^\s{0,3}>\s?/.test(line)) {
          out.push({ t: 'quote', text: line.replace(/^\s{0,3}>\s?/, '') })
          continue
        }
        /* 三个连续分隔线：长文里当场景切换，短稿里不特殊处理 */
        if (scenes === true && /^\s{0,3}([-*_])\1{2,}\s*$/.test(line)) {
          out.push({ t: 'sep', text: '' })
          continue
        }
        out.push({ t: 'p', text: line })
      }
      return out
    }

      /** 把正文按行拆成可渲染的块：只认 h2 / quote / p，其余原样当段落。 */
      /** 文案台分段：短稿，不把分隔线当场景切换。 */
      function copyBlocksOf(text) {
        return blocksOf(text, false)
      }

      /**
       * 数正文字数：与 Host 侧 copy-desk 的算法保持一致（非空白字符）。
       *
       * markdown 标记符号不计入 —— 用户看到的「# 标题」是 2 个字，不是 3 个。
       */
      function copyWordCount(text) {
        let body = String(text)
        if (body.startsWith('---')) {
          const end = body.indexOf('\n---', 3)
          if (end >= 0) body = body.slice(end + 4)
        }
        const plain = body
          .replaceAll('\r\n', '\n')
          .split('\n')
          .map((line) => line
            .replace(/^\s{0,3}#{1,6}\s+/, '')
            .replace(/^\s{0,3}>\s?/, '')
            .replace(/^\s{0,3}[-*+]\s+\[[ xX]\]\s+/, '')
            .replace(/^\s{0,3}[-*+]\s+/, '')
            .replace(/^\s{0,3}\d+\.\s+/, '')
            .replace(/^\s{0,3}([-*_]){3,}\s*$/, ''))
          .join('\n')
          .replace(/\*\*|__|`|~~/g, '')
          .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
          .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        return plain.replace(/\s+/g, '').length
      }

      /** 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前 / 日期。左栏 meta 行用。 */
      function stampOf(mtime) {
        if (typeof mtime !== 'number' || !isFinite(mtime) || mtime <= 0) return ''
        const diff = Date.now() - mtime
        if (diff < 60 * 1000) return '刚刚'
        if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前'
        if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + ' 小时前'
        if (diff < 7 * 24 * 60 * 60 * 1000) return Math.floor(diff / 86400000) + ' 天前'
        const d = new Date(mtime)
        return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'
      }

      // 左栏：搜索 + 按状态分组 + 真实稿件
      function CopyList(props) {
        const t = props.t
        const rawTree = Array.isArray(props.tree) ? props.tree : []
        /*
         * 摊平「文案」这一层（2026-11-19 大王要求）：
         * 文案\ 对文案区来说就是库本身，不是库里的一个分组。
         * 判据与素材库 flatTree 一致：顶层只有一个节点、是目录、且 library === name。
         * 注意 path 不动（还是「文案/xxx」），否则路径守卫会拒。
         */
        const tree = rawTree.length === 1 && rawTree[0].type === 'dir' && rawTree[0].library === rawTree[0].name
          ? (Array.isArray(rawTree[0].children) ? rawTree[0].children : [])
          : rawTree
        const query = props.query
        const setQuery = props.onQuery
        const activePath = props.activePath
        const sortBy = props.sortBy
        /* 加号下拉（2026-11-24 大王复定：新建分组 / 新建稿件仍然走加号打开，不铺开） */
        /* 树的实际展开状态由父组件传入（见 CopyBoard 里的说明） */
        const treeExpanded = props.treeExpanded || {}
        const [newOpen, setNewOpen] = useState(false)
        /* 下拉菜单的 fixed 坐标（2026-11-18 改 fixed 置顶，坐标由 dropPositionOf 算） */
        const [newMenuPos, setNewMenuPos] = useState(null)
        /* 加号按钮 ref —— 算菜单位置要用它的 getBoundingClientRect */
        const newBtnRef = useRef(null)
        /* 排序下拉开合（2026-11-18 修黑屏：以前漏定义，读 sortOpen 直接崩） */
        const [sortOpen, setSortOpen] = useState(false)



        /* 点外面收起加号菜单 */
        useEffect(() => {
          if (!newOpen) return undefined
          const onDown = (event) => {
            const node = event.target
            if (node && typeof node.closest === 'function' && node.closest('.vp-newinline') !== null) return
            setNewOpen(false)
            setNewMenuPos(null)
          }
          document.addEventListener('mousedown', onDown)
          return () => document.removeEventListener('mousedown', onDown)
        }, [newOpen])
        /* 只要有目录展开过，按钮就显示「全部收起」（点它收起全部） */
        const hasAnyExpanded = Object.keys(treeExpanded).length > 0


        /*
         * 收起状态（2026-11-24 大王要求）：整条左栏缩成 30px 窄栏，
         * 只留一个按钮，点它还原。照抄右栏 .cb-aside-rail 的做法，
         * 这样左右两侧的「收起」是同一套观感。
         */
        if (props.panelHidden === true) {
          return h(
            'div',
            { className: 'cb-list cb-list-fold', style: props.style },
            h('button', {
              type: 'button',
              className: 'cb-list-rail',
              title: t('panelShow'),
              'aria-label': t('panelShow'),
              onClick: () => { if (typeof props.onTogglePanel === 'function') props.onTogglePanel() },
            },
              h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' }),
              h('span', { className: 'cb-list-rail-t' }, t('copyDrafts')),
            ),
          )
        }

        return h(
          'div',
          { className: 'cb-list', style: props.style },
          /* 搜索框 + 收起左栏按钮同一行（2026-11-24 大王要求：按钮挪到搜索栏右侧） */
          h('div', { className: 'cb-searchrow' },
            h(
              'div',
              { className: 'cb-search' },
              h(CbIcon, { name: 'search', small: true }),
              h('input', {
                className: 'cb-search-field',
                type: 'text',
                value: query,
                placeholder: t('copySearch'),
                onChange: (event) => setQuery(event.target.value),
              }),
              query !== ''
                ? h('button', {
                  type: 'button',
                  className: 'wb-search-clear',
                  title: t('searchClear'),
                  'aria-label': t('searchClear'),
                  onClick: () => setQuery(''),
                }, h(BoardIcon, { name: 'x', className: 'wb-ic-xs' }))
                : null,
            ),
            h('button', {
              type: 'button',
              className: 'cb-fold',
              title: t('panelHide'),
              'aria-label': t('panelHide'),
              onClick: () => { if (typeof props.onTogglePanel === 'function') props.onTogglePanel() },
            }, h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' })),
          ),
          /*
           * 标题行（2026-11-24 大王定）：
           *   · 收起/展开左栏的按钮挪到上面的搜索栏右侧（大王要求）
           *   · 标题「稿件」右边仍是加号，点开给「新建分组 / 新建稿件」两项
           *     （大王复定：这两项继续用加号打开，不铺开成两个按钮）
           */
          h('div', { className: 'cb-head' },
            h('span', { className: 'cb-head-title' }, t('copyDrafts')),
            h('div', { className: 'vp-newinline' },
              h('button', {
                type: 'button',
                className: 'vp-newbtn-round',
                ref: newBtnRef,
                'data-open': newOpen ? 'true' : 'false',
                title: t('vaultNew'),
                'aria-label': t('vaultNew'),
                onClick: () => {
                  /* fixed 定位：打开时用加号 rect 算坐标并夹在视口内 */
                  if (newOpen) { setNewOpen(false); setNewMenuPos(null); return }
                  const pos = dropPositionOf(newBtnRef.current, DROP_W)
                  if (pos === null) return
                  setNewMenuPos(pos)
                  setNewOpen(true)
                },
              }, '＋'),
              newOpen && newMenuPos ? h('div', {
                className: 'vp-newdrop',
                style: { left: newMenuPos.left + 'px', top: newMenuPos.top + 'px', width: DROP_W + 'px' },
              },
                h('button', {
                  type: 'button',
                  className: 'vp-newdrop-item',
                  onClick: () => {
                    setNewOpen(false)
                    setNewMenuPos(null)
                    if (typeof props.onCreateDir === 'function') props.onCreateDir()
                  },
                },
                  h('span', { className: 'vp-newdrop-ic' }, h(BoardIcon, { name: 'folder', className: 'wb-ic' })),
                  h('span', { className: 'vp-newdrop-t' }, t('copyNewGroup')),
                ),
                h('button', {
                  type: 'button',
                  className: 'vp-newdrop-item',
                  onClick: () => {
                    setNewOpen(false)
                    setNewMenuPos(null)
                    if (typeof props.onCreate === 'function') props.onCreate()
                  },
                },
                  h('span', { className: 'vp-newdrop-ic' }, h(BoardIcon, { name: 'fileText', className: 'wb-ic' })),
                  h('span', { className: 'vp-newdrop-t' }, t('copyNewDraft')),
                ),
              ) : null,
            ),
          /* 全部展开/收起 + 排序（2026-11-18 大王要求，与素材库一致） */
          h('button', {
            type: 'button',
            className: 'vp-treehead-btn cb-head-tail',
            onClick: () => {
              if (typeof props.onToggleExpand === 'function') props.onToggleExpand()
            },
            title: hasAnyExpanded ? t('vaultCollapseAll') : t('vaultExpandAll'),
          }, hasAnyExpanded ? t('vaultCollapseAll') : t('vaultExpandAll')),
          h('div', { className: 'vp-sortwrap' },
            h('button', {
              type: 'button',
              className: 'vp-treehead-btn vp-sortbtn',
              'data-open': sortOpen ? 'true' : 'false',
              title: t('vaultSortTitle'),
              onClick: () => setSortOpen((open) => !open),
            },
              h('span', { className: 'vp-sortbtn-txt' }, t('vaultSort')),
              h('span', { className: 'vp-sortbtn-caret' }, '▾'),
            ),
            sortOpen
              ? h('div', { className: 'vp-sortdrop' },
                SORT_OPTIONS.map((item) =>
                  h('button', {
                    key: item.id,
                    type: 'button',
                    className: 'vp-sortdrop-item',
                    'data-active': sortBy === item.id,
                    onClick: () => {
                      setSortOpen(false)
                      if (typeof props.onSort === 'function') props.onSort(item.id)
                    },
                  }, h('span', null, t(item.labelKey)), sortBy === item.id ? h('span', { className: 'vp-sortdrop-ok' }, h(BoardIcon, { name: 'check', className: 'wb-ic-xs' })) : null),
                ),
                h('div', { className: 'vp-sortdrop-sep' }),
                h('button', {
                  type: 'button',
                  className: 'vp-sortdrop-item vp-sortdrop-clear',
                  onClick: () => { setSortOpen(false); if (typeof props.onResetOrder === 'function') props.onResetOrder() },
                }, h('span', { className: 'vp-sortdrop-t' }, t('vaultSortClear'))),
              )
              : null,
          ),
          ),
          /* 搜索结果列表（接入后端 /search?scope=文案 全文与文件名检索） */
          props.searching === true
            ? h('div', { className: 'vp-resultlist cb-resultlist' },
              props.searchError ? h('div', { className: 'vp-error vp-pad' }, props.searchError) : null,
              !Array.isArray(props.searchResults) || props.searchResults.length === 0
                ? h('div', { className: 'vp-tree-empty vp-pad' }, t('vaultSearchEmpty'))
                : props.searchResults.map((item) => h('button', {
                  key: item.path,
                  type: 'button',
                  className: 'vp-resultrow',
                  title: item.path,
                  onClick: () => { if (typeof props.onPickSearch === 'function') props.onPickSearch(item) },
                },
                  h('span', { className: 'vp-resultname' }, item.name),
                  item.excerpt ? h('span', { className: 'vp-resultexcerpt' }, item.excerpt) : null,
                )),
            )
            : h(CopyTree, {
            t,
            nodes: tree,
            activePath,
            expandSignal: props.expandSignal,
            onExpandedChange: (next) => { if (typeof props.onExpandedChange === 'function') props.onExpandedChange(next) },
            onPick: (node) => props.onPick(node.path),
            onPickDir: (node) => { if (typeof props.onPickDir === 'function') props.onPickDir(node) },
            onRename: (node) => { if (typeof props.onRename === 'function') props.onRename(node) },
            onMove: (node) => { if (typeof props.onMove === 'function') props.onMove(node) },
            onCopyPath: (node) => { if (typeof props.onCopyPath === 'function') props.onCopyPath(node) },
            onCopyFile: (node) => { if (typeof props.onCopyFile === 'function') props.onCopyFile(node) },
            onDelete: (node) => { if (typeof props.onDelete === 'function') props.onDelete(node) },
            /* 原地改名（2026-11-19）：把「正在改哪一行」交给树，树负责画输入框 */
            rename: props.rename || null,
            /* 新建命名框（2026-11-24）：树负责在最上面画那一行空输入框 */
            pending: props.pending || null,
            /* 命名行落点所在的根目录名 + 空白处取消选中（2026-11-26） */
            rootPath: typeof props.rootPath === 'string' ? props.rootPath : '',
            onClearPick: props.onClearPick || null,
            onReorder: props.onReorder || null,
          }),
        )
      }
      function CopyDoc(props) {
        const t = props.t
        const doc = props.doc
        const meta = props.meta
        const mode = props.mode
        /* 阅读设置（2026-11-18）：外层容器用 */
        const reader = props.reader || {}

        // 没选稿件：给空状态，别显示假内容
        if (!doc) {
          return h(
            'div',
            {
              /*
               * 2026-11-18 修「文案区底色没变」：
               * 这里原来只挂 .cb-doc，没有 .dn-reader ——
               * 于是空状态走的是 .cb-doc 的 background: bg-base（亮色纯白 #ffffff），
               * 而左右两栏是 bg-module-platform #f5f6f7，看着就是「没变」。
               *
               * 有稿件时走的是下面 .dn-reader.cb-doc 那条路径，纸面由 ::before 画，
               * 所以「打开一篇稿子才好看、不打开就是纯白」——
               * 这套属性要跟下面那份保持一致。
               */
              className: 'dn-reader cb-doc',
              'data-rt-bg': reader.bg,
              'data-rf-font': reader.font,
              style: {
                '--dn-reader-size': (reader.fontSize || 14) + 'px',
                '--dn-reader-line': String(reader.line || 1.85),
              },
            },
            (() => {
              const st = props.stats || { files: 0, dirs: 0, lastUpdated: '暂无', lastName: '' }
              return h(
                'div',
                { className: 'vp-empty vp-launchpad cb-empty' },
                h(
                  'div',
                  { className: 'vp-empty-hd' },
                  h(
                    'div',
                    { className: 'vp-empty-hd-l' },
                    h('h2', { className: 'vp-empty-title' }, '文案区 · 创作启动台'),
                    h('div', { className: 'vp-empty-sub' }, props.hasDrafts ? t('copyPickFirstSub') : t('copyEmptyDirSub')),
                  ),
                  h(
                    'div',
                    { className: 'vp-empty-acts' },
                    h(
                      'button',
                      { type: 'button', className: 'vp-lp-btn is-primary', onClick: props.onCreate },
                      h(BoardIcon, { name: 'plus', className: 'wb-ic-sm' }),
                      h('span', null, t('copyNewDraft')),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'vp-stats-sec' },
                  h('div', { className: 'vp-sec-label' }, '文案库概览'),
                  h(
                    'div',
                    { className: 'vp-stats-grid' },
                    h(
                      'div',
                      { className: 'vp-stat-card' },
                      h('div', { className: 'vp-stat-k' }, '总稿件数'),
                      h('div', { className: 'vp-stat-v' }, String(st.files)),
                      h('div', { className: 'vp-stat-d' }, '当前文案区所有稿件'),
                    ),
                    h(
                      'div',
                      { className: 'vp-stat-card' },
                      h('div', { className: 'vp-stat-k' }, '分类目录'),
                      h('div', { className: 'vp-stat-v' }, String(st.dirs)),
                      h('div', { className: 'vp-stat-d' }, '分组与专题文件夹'),
                    ),
                    h(
                      'div',
                      { className: 'vp-stat-card' },
                      h('div', { className: 'vp-stat-k' }, '最近更新'),
                      h('div', { className: 'vp-stat-v is-sm' }, st.lastUpdated),
                      h('div', { className: 'vp-stat-d' }, st.lastName || '从左侧选择或新建稿件'),
                    ),
                  ),
                ),
                Array.isArray(props.recent) && props.recent.length > 0
                  ? h(
                    'div',
                    { className: 'vp-recent cb-recent' },
                    h(
                      'div',
                      { className: 'vp-recent-head' },
                      h('span', null, t('vaultRecent')),
                      h('span', { className: 'vp-recent-line' }),
                    ),
                    props.recent.map((item) => h(
                      'button',
                      {
                        key: item.path,
                        type: 'button',
                        className: 'vp-recent-item',
                        onClick: () => { if (typeof props.onOpenRecent === 'function') props.onOpenRecent(item) },
                        title: item.path,
                      },
                      h('span', { className: 'vp-recent-ic' }, h(BoardIcon, { name: 'fileText', className: 'wb-ic' })),
                      h('span', { className: 'vp-recent-name' }, item.name),
                      h('span', { className: 'vp-recent-path' }, dirOf(item.path)),
                      h('span', { className: 'vp-recent-time' }, relTime(item.at)),
                    )),
                  )
                  : null,
              )
            })(),
          )
        }

        const blocks = copyBlocksOf(doc.text)
        const words = copyWordCount(doc.text)
        const statusKey = COPY_STATUS_KEY[meta.status] || 'copyStatusDraft'

        return h(
          'div',
          {
            /*
             * 2026-11-18 修「配色不一致」：
             * .dn-reader 必须包住整个文档区（标题行 + 工具条 + 阅读栏 + 正文），
             * 而不是只包正文 —— 素材库就是这么做的（.dn-reader 包住整个三元）。
             * 只包正文的话，标题行和阅读栏会露出 .cb-doc 的 bg-base，
             * 而正文是纸面 bg-layer-1；暗色主题下这两者深浅不同，看着就是两块。
             */
            className: 'dn-reader cb-doc',
            'data-rt-bg': reader.bg,
            'data-rf-font': reader.font,
            style: {
              '--dn-reader-size': (reader.fontSize || 14) + 'px',
              '--dn-reader-line': String(reader.line || 1.85),
            },
          },
          h(
            'div',
            { className: 'cb-doc-head' },
            props.titleEdit
              ? h('input', {
                  className: 'cb-doc-title-input',
                  autoFocus: true,
                  value: props.titleEdit.value,
                  onChange: (event) => props.onTitleChange(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void props.onTitleCommit()
                    } else if (event.key === 'Escape') {
                      props.onTitleCancel()
                    }
                  },
                  onBlur: () => void props.onTitleCommit(),
                })
              : h(
                  'h1',
                  {
                    className: 'cb-doc-title',
                    'data-renamable': mode === 'edit' && doc.readOnly !== true ? 'true' : 'false',
                    onClick: () => {
                      if (mode === 'edit' && doc.readOnly !== true) props.onTitleStart()
                    },
                  },
                  doc.title !== '' ? doc.title : t('copyUntitled'),
                ),
            h(
              'div',
              { className: 'cb-doc-meta' },
            /*
             * 2026-11-18 大王要求：状态胶囊 / 路径 / 字数 / 时长都不在这行了，
             * 字数与时长统一放到文档底部。这里只留「阅读 / 编辑」切换。
             */
              h('span', { className: 'cb-dn-spacer' }),
              // 阅读 / 编辑：与素材库同一套观感
              /* 只读文件标一下（2026-11-23 大王要求） */
              doc.readOnly === true ? h(ReadOnlyBadge, { t }) : null,
            ),
          /* 文案台格式工具条：2026-11-18 需求6 —— 格式按钮全部去掉，
             阅读按钮由下面的 ReaderBar 独占一行方框 */
          ),
          /*
           * ── 阅读栏（2026-11-18 照搬素材库 .vpb-bar）──────────────────
           *   [字数] ‖ [字号▾ | 字体▾ | 行距▾ | 底色▾] ‖ [查找 复制] ‖ [保存状态 历史版本▾]
           */
          h(ReaderBar, {
            t,
            hasDoc: true,
            /* 字数只在文档底部显示（2026-11-18 合并到一处） */
            infoText: '',
            saveState: props.saveState,
            onFind: () => props.onFind(),
            onCopy: () => props.onCopyAll(),
            onReader: (cfg) => props.onReader(cfg),
            /* 历史版本（2026-11-19）：按当前稿件路径取快照列表 */
            docPath: doc.path,
            onRestored: () => props.onReloadDoc(doc.path),
            onInsertImage: doc.readOnly === true ? undefined : () => props.onInsertImage?.(),
            onAutoFormat: doc.readOnly === true ? undefined : () => props.onAutoFormat?.(),
          }),
          mode === 'read'
            ? h(
                'div',
                { className: 'cb-prose', onClick: onReadHeadingClick },
                blocks.map((block, index) => {
                  if (/^h[1-6]$/.test(block.t)) return h(block.t, { key: index, className: 'md-read-' + block.t }, block.text)
                  if (block.t === 'quote') return h('p', { key: index, className: 'cb-quote' }, block.text)
                  return h('p', { key: index }, block.text)
                }),
              )
            : h('div', { className: 'cb-edit-wrap' }, props.editor),
          h(
            'div',
            { className: 'cb-doc-foot' },
            h('span', null, h('b', null, String(words)), ' ' + t('copyWordUnit')),
            h('span', null, t('copyParaUnit') + ' ', h('b', null, String(blocks.length))),
            h('span', null, t('copyMinutesPrefix'), h('b', null, String(Math.max(1, Math.round(words / 320)))), t('copyMinutesUnit')),
            h(
              'div',
              { className: 'cb-foot-right' },
              props.error !== ''
                ? h('span', { className: 'cb-foot-err' }, props.error)
                : h(CbIcon, { name: 'checkCircle', small: true }),
              h('span', null, props.saveState === 'saving'
                ? t('copySaving')
                : props.dirty
                  ? t('copyDirty')
                  : t('copySaved')),
            ),
          ),
        )
      }

      // 右栏：写作助手（只此一块）
      function CopyBoard(props) {
        const t = props.t
        const root = typeof props.root === 'string' ? props.root : ''

        const [docs, setDocs] = useState([])
        const [statuses, setStatuses] = useState([])
        const [exists, setExists] = useState(false)
        const [loading, setLoading] = useState(true)
        const [query, setQuery] = useState('')
        const [copySearching, setCopySearching] = useState(false)
        const [copySearchResults, setCopySearchResults] = useState([])
        const [copySearchError, setCopySearchError] = useState('')
        const copySearchTimer = useRef(null)
        const copySearchSeq = useRef(0)
        useEffect(() => () => { if (copySearchTimer.current !== null) clearTimeout(copySearchTimer.current) }, [])
        const runCopySearch = async (val) => {
          const seq = ++copySearchSeq.current
          const kw = String(val || '').trim()
          if (kw === '') { setCopySearching(false); setCopySearchError(''); setCopySearchResults([]); return }
          setCopySearching(true)
          setCopySearchError('')
          try {
            const data = await vaultApiGet('/search?scope=' + encodeURIComponent('文案') + '&q=' + encodeURIComponent(kw))
            if (seq !== copySearchSeq.current) return
            setCopySearchResults(Array.isArray(data && data.items) ? data.items : [])
          } catch (err) {
            if (seq !== copySearchSeq.current) return
            setCopySearchError(messageOf(err))
          }
        }
        const onCopyQueryChange = (val) => {
          setQuery(val)
          if (copySearchTimer.current !== null) { clearTimeout(copySearchTimer.current); copySearchTimer.current = null }
          if (String(val || '').trim() === '') { void runCopySearch(''); return }
          copySearchTimer.current = setTimeout(() => { copySearchTimer.current = null; void runCopySearch(val) }, 200)
        }
        /* 需求5：从内存恢复上次选中的稿件 */
        const [activePath, setActivePath] = useState(() => BOARD_MEMO.copy.activePath || '')
        /* 需求5：选中的稿件写回内存，切板块回来能恢复 */
        useEffect(() => { BOARD_MEMO.copy.activePath = activePath }, [activePath])
        /* 目录树（2026-11-18：左栏改树，数据来自 /copy-tree） */
        const [copyTree, setCopyTree] = useState([])
        /* 阅读设置副本（2026-11-18）：ReaderBar 回调上来，应用到正文 */
        const [readerCfg, setReaderCfg] = useState({ fontSize: 14, font: '', line: 1.85, bg: '' })
        /* 排序 + 展开收起（2026-11-18） */
        const [copySort, setCopySort] = useState('name')
        const copyConsoleOpen = props.consoleOpen === true
        const setCopyConsoleOpen = (v) => { if (typeof props.onSetConsoleOpen === 'function') props.onSetConsoleOpen(Boolean(v)) }
        const copyAssistRef = useRef(null)
        const [copyAssistStatus, setCopyAssistStatus] = useState({ sessionId: '', busy: false, running: false, pendingInfo: null })
        const [copySubagents, setCopySubagents] = useState({ lead: { active: false, phase: 'idle', toolName: '' }, agents: [], events: [] })
        const refreshCopySubagents = async (sid) => {
          const id = typeof sid === 'string' ? sid : copyAssistStatus.sessionId
          if (!id) { setCopySubagents({ lead: { active: false, phase: 'idle', toolName: '' }, agents: [], events: [] }); return }
          try {
            const res = await vaultApiGet('/studio-subagents?session=' + encodeURIComponent(id))
            if (res && typeof res === 'object') setCopySubagents(res)
          } catch {}
        }
        useEffect(() => {
          if (!copyConsoleOpen) return undefined
          void refreshCopySubagents(copyAssistStatus.sessionId)
          if (!copyAssistStatus.sessionId) return undefined
          const timer = setInterval(() => { void refreshCopySubagents(copyAssistStatus.sessionId) }, copyAssistStatus.busy ? 1500 : 5000)
          return () => clearInterval(timer)
        }, [copyConsoleOpen, copyAssistStatus.sessionId, copyAssistStatus.busy])
        const dispatchCopy = (promptText) => {
          if (!copyAssistRef.current || typeof copyAssistRef.current.fill !== 'function') { flash('文案助手尚未就绪'); return }
          setCopyConsoleOpen(false)
          copyAssistRef.current.fill(promptText)
          flash('已填入文案助手输入框，修改或补充后即可发送')
        }
        /* 需求4：初始 n=1 触发一次全展开 —— 否则按钮显示「全部收起」但树是收起的 */
        const [expandSignal, setExpandSignal] = useState({ n: 0, mode: 'none' })
        /*
         * 树的实际展开状态（2026-11-18）。
         *
         * 状态放这一层（CopyBoard），因为两个地方都要用：
         *   · CopyList 要用它显示按钮文案（「全部展开」还是「全部收起」）
         *   · toggleExpand 要用它决定下一步是展开还是收起
         * 放 CopyList 会变成跨组件引用（toggleExpand 在 CopyBoard），会崩。
         * 由 CopyTree 上报。
         */
        const [treeExpanded, setTreeExpanded] = useState({})
        /* 树操作的自绘输入条（2026-11-18）：{ kind, node, value } 或 null */
        const [treePrompt, setTreePrompt] = useState(null)
        /*
         * 改名防重入（2026-11-19）：原地输入框会同时触发 Enter 与 blur，
         * 两个回调拿到同一份旧 state，没有闸门会 POST 两次（第二次必然重名失败）。
         */
        const renameGuard = useRef({ done: false })
        /*
         * 新建命名框（2026-11-24 大王要求）：{ kind: 'dir' | 'file', value } | null。
         * 点 ＋ 只摆出这一行，写名字回车才创建，空名字等于取消。
         */
        const [createPending, setCreatePending] = useState(null)
        const [doc, setDoc] = useState(null)
        const [draft, setDraft] = useState('')
        /* 图片缓存戳（2026-11-24 粘贴图片）：重传同名图片时靠它刷掉浏览器缓存。 */
        const [imageTick, setImageTick] = useState(0)
        /* 图片行的地址解析：传当前文档路径，相对路径按它的目录算。 */
        const docImageSrc = previewImageSrcOf(doc ? doc.path : '', imageTick)
        /* 单模式（2026-11-23）：普通稿件恒为编辑态，只读电子书才走阅读态。 */
        const mode = doc !== null && doc.readOnly === true ? 'read' : 'edit'
        const [saveState, setSaveState] = useState('idle')
        const [error, setError] = useState('')
        const [notice, setNotice] = useState('')
        /* AI 请求进行中：按钮转圈、防止连点发两次 */
        const [aiBusy, setAiBusy] = useState(false)
        /*
         * 切到工作台外再切回来（2026-11-19 大王要求）：主面板 main 是 keyed
         * slot，切到会话页时整个工作台被卸载，阅读/编辑模式与滚动位置都会丢。
         * 这里把它们写回内存，重新挂载时再还原。
         */
        useScrollMemo(BOARD_MEMO.copy, '.cb-editor-surface', doc ? doc.path : '')
        /* 三块区域宽度（2026-11-18 可拖宽；2026-11-26 持久化到 localStorage） */
        const [listW, setListW] = useState(() => {
          try {
            const v = Number(window.localStorage.getItem('dsh-notes:copyListW'))
            return Number.isFinite(v) && v > 0 ? Math.min(460, Math.max(160, v)) : 240
          } catch { return 240 }
        })
        const [asideW, setAsideW] = useState(() => {
          try {
            const v = Number(window.localStorage.getItem('dsh-notes:copyAsideW'))
            return Number.isFinite(v) && v > 0 ? Math.min(640, Math.max(200, v)) : 268
          } catch { return 268 }
        })
        useEffect(() => {
          try { window.localStorage.setItem('dsh-notes:copyListW', String(listW)) } catch {}
        }, [listW])
        useEffect(() => {
          try { window.localStorage.setItem('dsh-notes:copyAsideW', String(asideW)) } catch {}
        }, [asideW])
        /* 左栏收起（2026-11-24 大王要求）：整条缩成 30px 窄栏，只留一个展开按钮 */
        const [panelHidden, setPanelHidden] = useState(false)
        /* 章节目录里当前点亮的那一条（2026-11-24 方案 B）：点了才亮，跟着指针走 */
        const [outlineActive, setOutlineActive] = useState('')
        /* 文案区最近打开（2026-11-26：存 reader-settings.copyRecent，与素材区独立） */
        const [copyRecent, setCopyRecent] = useState([])
        const copyRecentRef = useRef([])
        useEffect(() => {
          let alive = true
          vaultApiGet('/settings')
            .then((data) => {
              if (!alive || !data || !Array.isArray(data.copyRecent)) return
              const capped = data.copyRecent.slice(0, 5)
              copyRecentRef.current = capped
              setCopyRecent(capped)
            })
            .catch(() => {})
          return () => { alive = false }
        }, [])
        const rememberCopyRecent = (path, name) => {
          if (typeof path !== 'string' || path === '') return
          const displayName = name || path.split('/').pop()
          const next = [{ path, name: displayName, at: Date.now() }]
            .concat(copyRecentRef.current.filter((row) => row.path !== path))
            .slice(0, 5)
          copyRecentRef.current = next
          setCopyRecent(next)
          void vaultApiPost('/settings', { copyRecent: next }).catch(() => {})
        }
        const pruneCopyRecent = (nextTree) => {
          const alive = collectPaths(nextTree)
          const kept = copyRecentRef.current.filter((row) => alive.has(row.path))
          if (kept.length === copyRecentRef.current.length) return
          copyRecentRef.current = kept
          setCopyRecent(kept)
          void vaultApiPost('/settings', { copyRecent: kept }).catch(() => {})
        }

        const editorRef = useRef(null)
        const noticeTimer = useRef(null)
        const saveTimer = useRef(null)

        const flash = (text) => {
          setNotice(text)
          if (noticeTimer.current) clearTimeout(noticeTimer.current)
          noticeTimer.current = setTimeout(() => {
            noticeTimer.current = null
            setNotice('')
          }, 1800)
        }

        /** 复制某个节点的绝对路径（文案区左树右键菜单用，文件夹与文件都行）。 */
        const copyEntryPath = async (node) => {
          if (!node || typeof node.path !== 'string' || node.path === '') return
          const ok = await writeClipboard(absolutePathOf(root, node.path))
          if (ok) flash(t('vaultPathCopied'))
        }
        const copyEntryFile = async (node) => {
          if (!node || typeof node.path !== 'string' || node.path === '') return
          try {
            await copyFileToSystemClipboard(node.path)
            flash(t('vaultFileCopied'))
          } catch (err) {
            flash(t('vaultCopyFileFailed') + messageOf(err))
          }
        }

        // 拉清单：换库根、改过稿、发给助手之后都要重拉（字数与状态会变）
        const reload = async (overrideSort) => {
          if (root === '') {
            setDocs([])
            setExists(false)
            setLoading(false)
            return
          }
          setLoading(true)
          try {
            const data = await vaultApiGet('/copy-list')
            setDocs(Array.isArray(data.docs) ? data.docs : [])
      /* 目录树（2026-11-18：左栏改树后需要；拉不到就空着，不影响列表） */
      try {
        const useSort = typeof overrideSort === 'string' && overrideSort !== '' ? overrideSort : copySort
        const treeData = await vaultApiGet('/copy-tree?sortBy=' + encodeURIComponent(useSort))
        const nextCopyTree = Array.isArray(treeData.tree) ? treeData.tree : []
        setCopyTree(nextCopyTree)
        pruneCopyRecent(nextCopyTree)
      } catch (err) {
        void err
        setCopyTree([])
      }
            setStatuses(Array.isArray(data.statuses) ? data.statuses : [])
            setExists(data.exists === true)
            setError('')
          } catch (err) {
            setDocs([])
            setExists(false)
            setError(t('copyLoadFailed') + messageOf(err))
          } finally {
            setLoading(false)
          }
        }

        useEffect(() => {
          setActivePath('')
          setDoc(null)
          setDraft('')
          setQuery('')
          void reload()
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [root])

        const seenCopyTick = useRef(props.refreshTick === undefined ? 0 : props.refreshTick)
        useEffect(() => {
          const tick = props.refreshTick === undefined ? 0 : props.refreshTick
          if (tick === seenCopyTick.current) return
          seenCopyTick.current = tick
          void reload()
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [props.refreshTick])

        const lastCopyFocusRef = useRef(0)
        useEffect(() => {
          const onFocus = () => {
            if (props.hidden === true) return
            const now = Date.now()
            if (now - lastCopyFocusRef.current < 3000) return
            lastCopyFocusRef.current = now
            void reload()
          }
          window.addEventListener('focus', onFocus)
          return () => window.removeEventListener('focus', onFocus)
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [props.hidden, root])

        /*
         * 切到工作台外再切回来：重新打开上次那篇稿件（2026-11-19 大王要求）。
         *
         * 上面的 root effect 会把 activePath 清空，所以必须等列表拉回来之后，
         * 再按内存里记的路径重新 pick 一次。restoredRef 保证只跑一次 ——
         * 否则用户主动关掉稿件后会被这里悄悄又打开。
         */
        const copyRestoredRef = useRef(false)
        const memoCopyPathAtMount = useRef(typeof BOARD_MEMO.copy.activePath === 'string' ? BOARD_MEMO.copy.activePath : '')
        useEffect(() => {
          if (copyRestoredRef.current) return
          if (docs.length === 0) return
          copyRestoredRef.current = true
          const path = typeof memoCopyPathAtMount.current === 'string' ? memoCopyPathAtMount.current : ''
          if (path === '') return
          if (!docs.some((item) => item && item.path === path)) return
          void pick(path)
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [docs])

        useEffect(
          () => () => {
            if (noticeTimer.current) clearTimeout(noticeTimer.current)
            if (saveTimer.current) clearTimeout(saveTimer.current)
          },
          [],
        )

        // 打开一篇稿件
        const pick = async (path) => {
          if (path === activePath && doc) return
          if (doc && doc.path !== path && doc.text !== draft) {
            void vaultApiPost('/file', { path: doc.path, content: draft, expectedMtime: doc.mtime }, 'PUT').catch(() => {})
          }
          setError('')
          setActivePath(path)
          try {
            const data = await vaultApiGet('/file?path=' + encodeURIComponent(path))
            const text = typeof data.text === 'string' ? data.text : ''
            const row = docs.find((item) => item.path === path)
            const docTitle = row ? row.title : vaultTitleOf(path)
            setDoc({
              path,
              title: docTitle,
              text,
              mtime: data.mtime,
              readOnly: data.readOnly === true,
            })
            setDraft(text)
            setSaveState('idle')
            rememberCopyRecent(path, docTitle)
          } catch (err) {
            setDoc(null)
            setError(t('copyLoadFailed') + messageOf(err))
          }
        }

        /*
         * 标题原地改名（2026-11-19 大王要求）：
         * 编辑模式下点标题就变成输入框，不再弹任何浮条；阅读模式标题是纯文本。
         * 文案区的「标题」其实就是文件名，改名走 /rename 后重新读一遍正文。
         */
        const [titleEdit, setTitleEdit] = useState(null)
        const titleGuard = useRef(false)
        const startTitleEdit = () => {
          if (!doc || doc.readOnly === true) return
          titleGuard.current = false
          setTitleEdit({ value: doc.title !== '' ? doc.title : vaultTitleOf(doc.path) })
        }
        const closeTitleEdit = () => {
          titleGuard.current = true
          setTitleEdit(null)
        }
        const commitTitleEdit = async () => {
          if (!titleEdit || !doc) return
          if (titleGuard.current) return
          titleGuard.current = true
          const typed = String(titleEdit.value).trim()
          const oldBase = doc.title !== '' ? doc.title : vaultTitleOf(doc.path)
          if (typed === '' || typed === oldBase) {
            setTitleEdit(null)
            return
          }
          const oldPath = doc.path
          const dir = oldPath.includes('/') ? oldPath.slice(0, oldPath.lastIndexOf('/') + 1) : ''
          try {
            if (doc.text !== draft) await save(true)
            const res = await vaultApiPost('/rename', { path: oldPath, name: typed + '.md' })
            const nextPath = res && typeof res.path === 'string' && res.path !== '' ? res.path : dir + typed + '.md'
            setTitleEdit(null)
            const data = await vaultApiGet('/file?path=' + encodeURIComponent(nextPath))
            const text = typeof data.text === 'string' ? data.text : ''
            setActivePath(nextPath)
            setDoc({ path: nextPath, title: typed, text, mtime: data.mtime, readOnly: data.readOnly === true })
            setDraft(text)
            setSaveState('idle')
            void reload()
            flash(t('vaultRenamed'))
          } catch (err) {
            titleGuard.current = false
            setError(t('vaultRenameFailed') + messageOf(err))
          }
        }

        /*
         * 历史版本恢复后重读正文（2026-11-19）：
         * 不用 pick() —— 那条路会重置 mode / activePath，
         * 恢复完还停在阅读态、用户得再点一次编辑，体验很怪。
         * 这里只把内容和 mtime 换掉，模式与选中都不动。
         */
        const reloadDoc = async (path) => {
          try {
            const data = await vaultApiGet('/file?path=' + encodeURIComponent(path))
            const text = typeof data.text === 'string' ? data.text : ''
            setDoc({ ...doc, path, text, mtime: data.mtime, readOnly: data.readOnly === true })
            setDraft(text)
            setSaveState('idle')
            flash(t('vaultSnapshotRestored'))
          } catch (err) {
            setError(t('copyLoadFailed') + messageOf(err))
          }
        }

        // 保存：磁盘只写 md 原文，带 expectedMtime 防冲突
        const save = async (silent) => {
          if (!doc) return
          setSaveState('saving')
          try {
            const saved = await vaultApiPost('/file', { path: doc.path, content: draft, expectedMtime: doc.mtime }, 'PUT')
            setDoc({ ...doc, text: draft, mtime: saved.mtime })
            setSaveState('saved')
            if (!silent) flash(t('copySaved'))
            void reload()
          } catch (err) {
            setSaveState('error')
            setError(t('copySaveFailed') + messageOf(err))
          }
        }

        /* 复制全文（ReaderBar 用）：复用素材库那套 writeClipboard，失败静默 */
        const copyAll = async () => {
          if (!doc) return
          const ok = await writeClipboard(draft !== '' ? draft : (doc.text || ''))
          if (ok) flash(t('copied'))
        }

        /*
         * 树的三个文件操作（2026-11-18 左栏改树后需要）。
         * 复用素材库那几条已有路由：/rename /move /delete，
         * 都走 assertInLibrary 守卫，只能动「文案」库里的东西。
         */
        /*
         * 重命名：打开自绘输入条（不能用 window.prompt —— Electron 没有）。
         * 实际写盘在 promptCommit 里。
         */
        const renameNode = (node) => {
          if (!node) return
          renameGuard.current = { done: false }
          setTreePrompt({ kind: 'rename', node, value: node.name })
        }

        /* 移动：同样走自绘输入条 */
        const moveNode = (node) => {
          if (!node) return
          setTreePrompt({ kind: 'move', node, value: '文案' })
        }

        const deleteNode = async (node) => {
          if (!node) return
          if (!(await confirmDialog(t('vaultDeleteConfirm') + node.name + '？', { danger: true }))) return
          try {
            await vaultApiPost('/delete', { path: node.path })
            if (activePath === node.path) setActivePath('')
            void reload()
            flash(t('vaultDeleted'))
          } catch (err) {
            flash(t('vaultDeleteFailed') + messageOf(err))
          }
        }

        /**
         * 提交树操作输入条（重命名 / 移动）。
         *
         * 为什么自绘而不用 window.prompt：DSH 是 Electron，
         * 渲染进程没有 prompt，调用会直接返回 null（界面表现为「点了没反应」）。
         */
        const promptCommit = async () => {
          if (!treePrompt) return
          const { kind, node, value } = treePrompt
          if (kind === 'rename') {
            if (renameGuard.current.done) return
            renameGuard.current.done = true
          }
          const typed = String(value || '').trim()
          if (typed === '' || (node && typed === node.name)) { setTreePrompt(null); return }
          setTreePrompt(null)
          try {
            if (kind === 'rename') {
              await vaultApiPost('/rename', { path: node.path, name: typed })
              flash(t('vaultRenamed'))
            } else {
              await vaultApiPost('/move', { path: node.path, targetDir: typed })
              flash(t('vaultMoved'))
            }
            void reload()
          } catch (err) {
            if (kind === 'rename') renameGuard.current.done = false
            flash((kind === 'rename' ? t('vaultRenameFailed') : t('vaultMoveFailed')) + messageOf(err))
          }
        }

        /*
         * 打开查找（ReaderBar 用）。
         * 文案台正文是 contenteditable / 渲染块，没有素材库那套查找高亮设施，
         * 所以这里用浏览器原生查找面板，行为等价（Ctrl+F 同一个东西）。
         */
        const openFind = () => {
          if (typeof window !== 'undefined' && typeof window.find === 'function') {
            window.find('', false, false, true, false, false, false)
          }
        }


        // 有改动就等 1.2 秒自动存（与素材库同一节奏）
        useEffect(() => {
          if (!doc || doc.text === draft) return undefined
          if (saveTimer.current) clearTimeout(saveTimer.current)
          saveTimer.current = setTimeout(() => {
            saveTimer.current = null
            void save(true)
          }, 1200)
          return () => {
            if (saveTimer.current) clearTimeout(saveTimer.current)
          }
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [draft, doc])

        /* 离开时立即落盘（同素材区） */
        useFlushOnLeave(() => {
          if (!doc || doc.text === draft) return
          void save(true)
        })

        const textToEditor = (node, text) => {
          if (!node) return
          mdPaintEditor(node, String(text).replaceAll('\u00a0', ' '), -1, null, docImageSrc)
        }
        const readSelection = () => readSelectionIn(editorRef.current)
        const setCaret = (node, offset) => setCaretIn(node, offset, draft)
        
        /* 编辑态实时预览（2026-11-19 大王要求）：非当前行隐藏 md 符号但保留效果，
           当前行显示符号；删掉符号效果同步消失。三处编辑器共用同一个 hook。 */
        const mdPreview = useMdPreview({
          editorRef,
          draft,
          setDraft,
          editorToText,
          uploadImage: uploadPastedImage,
          onInsertImage: (sel) => {
            void pickImageFromVault((rel, name) => {
              const alt = String(name || 'image').replace(/\.[^.]+$/, '')
              const snippet = '![' + alt + '](' + rel + ')'
              setDraft((prev) => insertImageSnippet(prev, snippet, sel))
              setImageTick((tick) => tick + 1)
            }, (err) => setError(t('imagePasteFailed') + messageOf(err)))
          },
          imageSrc: docImageSrc,
          readOnly: doc !== null && doc.readOnly === true,
          t,
          onError: (err) => { setError(t('imagePasteFailed') + messageOf(err)); setImageTick((tick) => tick + 1) },
        })

        /**
         * 格式按钮：往纯文本里插 markdown 标记。
         * 绝不生成 HTML —— 磁盘只存 md，编辑器是纯文本（契约底线 2）。
         */
        const applyFormat = (kind) => {
          if (!doc) return
          const picked = readSelection() || { start: 0, end: 0 }
          const start = picked.start
          const end = picked.end
          const value = draft
          const selected = value.slice(start, end)
          const lineStart = value.lastIndexOf('\n', start - 1) + 1
          const lineHead = value.slice(lineStart)
          let next = value
          let caret = start
          if (kind === 'bold') {
            const text = selected !== '' ? selected : '加粗文字'
            next = value.slice(0, start) + '**' + text + '**' + value.slice(end)
            caret = start + 2 + text.length
          } else if (kind === 'h2') {
            // 已经有 ## 就去掉（第二次点等于取消）
            if (/^##\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(3)
              caret = Math.max(lineStart, start - 3)
            } else {
              next = value.slice(0, lineStart) + '## ' + lineHead
              caret = start + 3
            }
          } else if (kind === 'list') {
            if (/^-\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(2)
              caret = Math.max(lineStart, start - 2)
            } else {
              next = value.slice(0, lineStart) + '- ' + lineHead
              caret = start + 2
            }
          } else if (kind === 'quote') {
            if (/^>\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(2)
              caret = Math.max(lineStart, start - 2)
            } else {
              next = value.slice(0, lineStart) + '> ' + lineHead
              caret = start + 2
            }
          } else if (kind === 'image') {
            const text = '![](' + (selected !== '' ? selected : '图片路径') + ')'
            next = value.slice(0, start) + text + value.slice(end)
            caret = start + text.length
          }
          setDraft(next)
          requestAnimationFrame(() => {
            if (!editorRef.current) return
            textToEditor(editorRef.current, next)
            editorRef.current.focus()
            setCaret(editorRef.current, caret)
          })
        }

        /**
         * 改写 / 压缩：发出去 → 等这一轮的回复 → 把结果替换回正文。
         *
         * 这是「改写」该有的行为：点了之后正文真的变了，而不是只往会话里塞一条消息。
         * 三条规矩：
         *   ① 有选中就只替换选中那段；没选中才动整篇
         *   ② 整篇太长时先问一句（20,835 字的稿子无脑发一次就是两万多字上下文）
         *   ③ 助手没吐出正文（被中断 / 只调工具）就如实提示，不改文档
         *
         * 发消息与等结果都走 assistantApi.askOnce —— 会话还是那个工作台会话，
         * 右栏照样能看到这次请求，符合「任务出现在会话里」的预期。
         */
        const sendToAssist = async (how) => {
          if (!doc) return
          if (root === '') {
            flash(t('assistNeedWorkspace'))
            return
          }
          const picked = readSelection()
          const hasSelection = picked && picked.end > picked.start
          const body = hasSelection ? draft.slice(picked.start, picked.end) : draft
          if (body.trim() === '') {
            flash(t('copyNoSelection'))
            return
          }
          /* ② 整篇且很长：先确认，避免一次塞两万字进去 */
          if (!hasSelection && body.length > 3000) {
            const ok = await confirmDialog(t('copyConfirmWhole').replace('{n}', String(body.length)))
            if (!ok) return
          }
          const head = how === 'rewrite' ? t('copyRewritePrompt') : t('copyCompressPrompt')
          const message = head + '\n\n' + body
          setAiBusy(true)
          try {
            const api = assistantApi(props.ctx)
            const got = await api.askOnce(root, '', message)
            await api.saveBinding(root, got.id)
            /* ③ 没正文就如实说 */
            if (got.empty || got.text.trim() === '') {
              flash(t('copyAiEmpty'))
              return
            }
            /* ① 替换：有选中替换选中段，没选中替换整篇 */
            const start = hasSelection ? picked.start : 0
            const end = hasSelection ? picked.end : draft.length
            const next = draft.slice(0, start) + got.text + draft.slice(end)
            setDraft(next)
            requestAnimationFrame(() => {
              if (!editorRef.current) return
              textToEditor(editorRef.current, next)
              setCaret(editorRef.current, start + got.text.length)
            })
            flash(t('copyAiDone'))
          } catch (err) {
            const raw = messageOf(err)
            if (raw === 'ai-timeout') {
              flash(t('copyAiTimeout'))
            } else {
              setError(raw === 'no-workspace' ? t('assistNeedWorkspace') : t('copyAiFailed') + raw)
            }
          } finally {
            setAiBusy(false)
          }
        }

        /**
         * 复制公众号格式：本地做一次轻量转换，不联网、不改文件。
         *
         * 公众号编辑器吃 HTML，所以这里把 md 的几种常见标记换成最朴素的行内标签，
         * 粘过去能保住段落、标题、加粗、引用，不引入任何样式类。
         */
        const copyMp = async () => {
          if (!doc) return
          const blocks = copyBlocksOf(draft)
          const html = blocks
            .map((block) => {
              const inline = block.text
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/`(.+?)`/g, '<code>$1</code>')
              if (/^h[1-6]$/.test(block.t)) return '<' + block.t + '>' + inline + '</' + block.t + '>'
              if (block.t === 'quote') return '<blockquote>' + inline + '</blockquote>'
              return '<p>' + inline + '</p>'
            })
            .join('\n')
          // 同时给 HTML 和纯文本两份：公众号编辑器读 HTML，记事本之类读纯文本
          let ok = false
          try {
            if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.write === 'function') {
              await navigator.clipboard.write([
                new ClipboardItem({
                  'text/html': new Blob([html], { type: 'text/html' }),
                  'text/plain': new Blob([draft], { type: 'text/plain' }),
                }),
              ])
              ok = true
            }
          } catch {
            /* 退回纯文本 */
          }
          if (!ok) ok = await writeClipboard(draft)
          flash(ok ? t('copyCopiedMp') : t('copyCopyFailed'))
        }

        /*
         * 新建分组 / 新建稿件（2026-11-24 大王要求改）：
         * 点了 ＋ 不再立刻建出来 —— 先在树顶出一行空的命名框，
         * 写名字回车才真的建；留空就什么都不创建。
         */
        /* 全部展开/收起切换 */
        const toggleExpand = () => {
          /*
           * 按**当前实际状态**决定下一步（2026-11-18）：
           * 原来按 prev.mode 取反 —— 但 mode 只是上次的命令，
           * 切板块回来时它会被重置，和实际状态脱节，于是「点两下才对」。
           */
          setExpandSignal((prev) => ({ n: prev.n + 1, mode: Object.keys(treeExpanded).length > 0 ? 'none' : 'all' }))
        }

        /** 文案区摊平后的顶层名字（新建分组取名要避开它们）。 */
        const topNames = () => {
          const raw = copyTree
          const flat = raw.length === 1 && raw[0].type === 'dir' && raw[0].library === raw[0].name
            ? (Array.isArray(raw[0].children) ? raw[0].children : [])
            : raw
          return new Set(flat.map((node) => node.name))
        }

        /** 文案树摊平（剥掉「文案」库壳），与 topNames 的判法保持一致。 */
        const copyFlatten = () => {
          const raw = copyTree
          return raw.length === 1 && raw[0].type === 'dir' && raw[0].library === raw[0].name
            ? (Array.isArray(raw[0].children) ? raw[0].children : [])
            : raw
        }

        /** 按路径在文案树里找节点。 */
        const findCopyNode = (nodes, path) => {
          for (const node of nodes || []) {
            if (!node) continue
            if (node.path === path) return node
            if (node.type === 'dir') {
              const hit = findCopyNode(node.children, path)
              if (hit) return hit
            }
          }
          return null
        }

        /**
         * 某个目录下已用的名字（给新建项取名不撞车）。dirPath 为 文案\ 时取顶层。
         */
        const copyNamesIn = (dirPath) => {
          const out = new Set()
          const walk = (nodes) => {
            for (const node of nodes || []) {
              if (dirPath === '文案') { out.add(node.name); continue }
              if (node.path === dirPath) {
                for (const child of node.children || []) out.add(child.name)
                return
              }
              if (node.type === 'dir') walk(node.children)
            }
          }
          walk(copyFlatten())
          return out
        }

        /**
         * 文案区新建落点（2026-11-26 大王要求）：
         * 选中文件夹 → 里面；选中稿件 → 它所在目录；什么都没选 → 文案\ 根。
         */
        const copyCreateDir = () => {
          const path = typeof activePath === 'string' ? activePath : ''
          if (path === '' || path === '文案') return '文案'
          if (!path.startsWith('文案/')) return '文案'
          const node = findCopyNode(copyFlatten(), path)
          if (node && node.type === 'dir') return path
          const parent = dirOf(path)
          return parent === '' ? '文案' : parent
        }

        /*
         * 新建分组 / 新建稿件（2026-11-24 大王要求：确认才落盘）。
         * 点按钮只在树顶摆一行输入框（预填默认名），点确定 / 回车才建；
         * 取消 / Esc / 留空都不写盘。
         */
        const createGroup = () => {
          if (root === '') { flash(t('assistNeedWorkspace')); return }
          /* 2026-11-24 大王要求：预填默认名，点「确定」或回车才落盘 */
          /* 2026-11-26：落点跟随选中（选中文件夹 → 里面；选中稿件 → 它所在目录） */
          setCreatePending({ kind: 'dir', dir: copyCreateDir(), value: t('vaultNewDir') })
        }

        const createDraft = () => {
          if (root === '') {
            flash(t('assistNeedWorkspace'))
            return
          }
          setCreatePending({ kind: 'file', dir: copyCreateDir(), value: t('copyNewDraftName') })
        }

        /** 取消新建：收掉命名框，什么都没建。 */
        const cancelCreate = () => { setCreatePending(null) }

        /**
         * 点左树空白处（2026-11-26 大王要求）：取消选中，回到 文案\ 根新建。
         * 有没落盘的改动先存一次，再清空 —— 否则自动保存的定时器会拿旧 doc 写回。
         */
        const clearPick = () => {
          const finish = () => {
            setActivePath('')
            setDoc(null)
            setDraft('')
            setError('')
          }
          if (doc && doc.text !== draft) { void save(true).then(finish, finish) } else finish()
        }

        /** 提交新建：写名字才建；空名字直接收掉。 */
        const commitCreate = async () => {
          const pending = createPending
          if (pending === null) return
          const typed = String(pending.value || '').replace(/[\\/:*?"<>|]/g, '').trim()
          if (typed === '') { setCreatePending(null); return }
          /* 命名框先留着：建失败时能改名重试，成功那一路才收掉 */
          const isDir = pending.kind === 'dir'
          const suffix = isDir ? '' : '.md'
          /* 落点按选中项定（2026-11-26 大王要求），没记录时退回 文案\ 根 */
          const dir = typeof pending.dir === 'string' && pending.dir !== '' ? pending.dir : '文案'
          const taken = copyNamesIn(dir)
          let name = typed
          let n = 2
          while (taken.has(name + suffix)) { name = typed + ' ' + n; n += 1 }
          /* 一律带「文案/」前缀：服务端要的是库内相对路径（2026-11-26） */
          const path = dir + '/' + name + suffix
          try {
            if (isDir) {
              await vaultApiPost('/mkdir', { path })
              await reload()
            } else {
              await vaultApiPost('/newfile', { path })
              await vaultApiPost('/file', { path, content: '' }, 'PUT')
              await reload()
              await pick(path)
            }
            setCreatePending(null)
          } catch (err) {
            setError(t('copySaveFailed') + messageOf(err))
          }
        }

        // 搜索过滤：标题 + 文件名，大小写不敏感
        const q = query.trim().toLowerCase()
        const filtered = q === ''
          ? docs
          : docs.filter((item) =>
              (item.title + ' ' + item.name).toLowerCase().includes(q))

        const meta = doc
          ? docs.find((item) => item.path === doc.path) || { status: '草稿', hasMeta: false, statusFromFile: false }
          : { status: '草稿', hasMeta: false }

        const dirty = !!doc && doc.text !== draft

        /*
         * 章节目录（2026-11-24 大王定案方案 B）：右栏上半区显示当前稿件的标题大纲。
         * 复用素材区那套 buildDocOutline —— 它只认 `#` 开头的标题行，并且会跳过
         * 代码块里的内容，跟阅读态渲染是同一套判定，不会出现「目录里有、正文里没有」。
         */
        const outlineItems = buildDocOutline(null, doc, mode).map((node) => ({
          id: node.id,
          label: node.title,
          level: node.level,
          meta: '',
          line: node.line,
        }))

        return h(
          'div',
          { className: 'wb-pane cb-root', hidden: props.hidden === true },
          h(CopyList, {
            t,
            docs: filtered,
            statuses: statuses.length > 0 ? statuses : ['草稿', '进行中', '待发布', '已发布', '归档'],
            query,
            onQuery: onCopyQueryChange,
            searching: copySearching,
            searchResults: copySearchResults,
            searchError: copySearchError,
            onPickSearch: (item) => {
              onCopyQueryChange('')
              setExpandSignal((prev) => ({ n: prev.n + 1, mode: 'all' }))
              setCopyConsoleOpen(false)
              void pick(item.path)
            },
            activePath,
            loading,
            exists,
            onPick: (path) => void pick(path),
            /* 新建稿件（2026-11-18 修：以前直接调 createDraft，作用域里没有） */
            onCreate: () => void createDraft(),
            onCreateDir: createGroup,
            /* 排序 + 展开收起（2026-11-18） + 文件夹拖拽排序（2026-11-26） */
            sortBy: copySort,
            onSort: (id) => { setCopySort(id); void reload(id) },
            onReorder: (parent, names) => {
              void vaultApiPost('/order', { parent, names }).then(() => reload()).catch((err) => setError(messageOf(err)))
            },
            onResetOrder: () => {
              void vaultApiPost('/order-reset', { parent: '文案' }).then(() => reload()).catch((err) => setError(messageOf(err)))
            },
            treeExpanded,
            onExpandedChange: setTreeExpanded,
            onToggleExpand: toggleExpand,
            expandSignal: expandSignal,
            /* 树视图（2026-11-18 左栏改树） */
            tree: copyTree,
            /* 点目录也设选中（2026-11-19）：原来给的是空函数，选中的文件夹永远不高亮 */
            onPickDir: (node) => setActivePath(node.path),
            onRename: (node) => void renameNode(node),
            onMove: (node) => void moveNode(node),
            onCopyPath: (node) => void copyEntryPath(node),
            onCopyFile: (node) => void copyEntryFile(node),
            onDelete: (node) => void deleteNode(node),
            /*
             * 原地改名（2026-11-19 大王要求）：不再弹底部输入条，
             * 由树把那行名字直接换成输入框。这里只描述「正在改哪一行」。
             */
            rename: treePrompt && treePrompt.kind === 'rename' && treePrompt.node
              ? {
                path: treePrompt.node.path,
                value: treePrompt.value,
                onValue: (next) => setTreePrompt({ ...treePrompt, value: next }),
                commit: () => void promptCommit(),
                cancel: () => { renameGuard.current.done = true; setTreePrompt(null) },
              }
              : null,
            /* 新建命名框（2026-11-24）：只描述状态，输入框由树画 */
            pending: createPending
              ? {
                kind: createPending.kind,
                dir: createPending.dir,
                value: createPending.value,
                onValue: (next) => setCreatePending({ ...createPending, value: next }),
                commit: () => void commitCreate(),
                cancel: () => cancelCreate(),
              }
              : null,
            /* 命名行落点 + 点空白取消选中（2026-11-26） */
            rootPath: '文案',
            onClearPick: clearPick,
            style: copyConsoleOpen ? { display: 'none' } : { width: (panelHidden ? 30 : listW) + 'px' },
            panelHidden,
            onTogglePanel: () => setPanelHidden((hidden) => !hidden),
          }),
          /* 左栏收起或控制台开启时不渲染分隔线 */
          (copyConsoleOpen || panelHidden) ? null : h(Splitter, {
            className: 'cb-split',
            width: listW,
            applyWidth: setListW,
            min: 160,
            max: 460,
            dir: 'right',
          }),
            /*
             * 树操作的自绘输入条（2026-11-18）：重命名 / 移动。
             * 照写作台 wbg-newproj-bar 的做法：回车提交、Esc 取消。
             */
            treePrompt && treePrompt.kind !== 'rename'
              ? h('div', { className: 'cb-prompt-bar' },
                h('span', { className: 'cb-prompt-k' },
                  treePrompt.kind === 'rename' ? t('vaultRename') : t('vaultMoveTo'),
                ),
                h('input', {
                  className: 'cb-prompt-input',
                  type: 'text',
                  autoFocus: true,
                  value: treePrompt.value,
                  onChange: (event) => setTreePrompt({ ...treePrompt, value: event.target.value }),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') { event.preventDefault(); void promptCommit() }
                    if (event.key === 'Escape') { event.preventDefault(); setTreePrompt(null) }
                  },
                }),
                h('button', {
                  type: 'button',
                  className: 'cb-prompt-go',
                  onClick: () => void promptCommit(),
                }, t('ok')),
                h('button', {
                  type: 'button',
                  className: 'cb-prompt-x',
                  onClick: () => setTreePrompt(null),
                }, '✕'),
              )
              : null,
          copyConsoleOpen
            ? h(BoardConsole, {
              boardKey: 'copy',
              boardTitle: '文案控制台',
              flowTitle: '文案流程',
              emptyFlowHint: '文案区不强套固定流程图，改写润色 / 精简压缩 / 起标题 / 结构拆解 / 短篇拆书请直接使用助手输入框左下角的「专属工具」菜单。',
              backLabel: '切回正文',
              showProjects: false,
              assistantStatus: copyAssistStatus,
              subagentData: copySubagents,
              onRefreshSubagents: () => void refreshCopySubagents(),
              onDispatch: dispatchCopy,
              onBackToEditor: () => setCopyConsoleOpen(false),
              flash,
              steps: [],
            })
            : h(CopyDoc, {
            t,
            reader: readerCfg,
            /* 阅读设置回调（2026-11-18）：交给 ReaderBar，往上反映到 readerCfg */
            onReader: (cfg) => setReaderCfg(cfg),
            doc,
            meta,
            mode,
            dirty,
            saveState,
            error,
            disabled: false,
            onFormat: applyFormat,
            onAssist: (how) => void sendToAssist(how),
            aiBusy,
            onCopyMp: () => void copyMp(),
            onCreate: () => void createDraft(),
            hasDrafts: docs.length > 0 || copyFlatten().length > 0,
            stats: (() => {
              let files = 0
              let dirs = 0
              const walk = (nodes) => {
                if (!Array.isArray(nodes)) return
                for (const nd of nodes) {
                  if (!nd) continue
                  if (nd.kind === 'dir' || nd.type === 'dir' || Array.isArray(nd.children)) {
                    dirs += 1
                    walk(nd.children)
                  } else {
                    files += 1
                  }
                }
              }
              walk(copyTree)
              if (files === 0 && docs.length > 0) files = docs.length
              return {
                files,
                dirs,
                lastUpdated: copyRecent.length > 0 && copyRecent[0] && copyRecent[0].at ? relTime(copyRecent[0].at) : '暂无',
                lastName: copyRecent.length > 0 && copyRecent[0] ? copyRecent[0].name : '',
              }
            })(),
            recent: copyRecent,
            onOpenRecent: (item) => { if (item && typeof item.path === 'string' && item.path !== '') void pick(item.path) },
            /* ReaderBar 的三个回调（2026-11-18） */
            onCopyAll: () => void copyAll(),
            onFind: openFind,
            onInsertImage: () => {
              const sel = editorRef.current ? readSelectionIn(editorRef.current) : null
              void pickImageFromVault((rel, name) => {
                const alt = String(name || 'image').replace(/\.[^.]+$/, '')
                const snippet = `![${alt}](${rel})`
                setDraft((prev) => insertImageSnippet(prev, snippet, sel))
                setDoc((prev) => (prev ? { ...prev, dirty: true } : prev))
                if (typeof props.onVaultMutated === 'function') props.onVaultMutated()
              }, (err) => setError(messageOf(err)))
            },
            onAutoFormat: () => {
              setDraft((prev) => autoFormatMarkdown(prev))
              setDoc((prev) => (prev ? { ...prev, dirty: true } : prev))
            },
            /* 历史版本恢复后重读正文（2026-11-19）：不进 pick 以免重置 mode */
            onReloadDoc: (path) => void reloadDoc(path),
            /* 标题原地改名（2026-11-19）：编辑模式下点标题变输入框 */
            titleEdit,
            onTitleStart: startTitleEdit,
            onTitleChange: (value) => setTitleEdit({ value }),
            onTitleCommit: commitTitleEdit,
            onTitleCancel: closeTitleEdit,
            /* 阅读态双击进编辑（2026-11-22 大王要求） */
            editor: h(MdEditorSurface, {
              key: 'cb-edit-surface',
              className: 'cb-editor-surface',
              editorRef,
              draft,
              mdPreview,
              onAfterBlur: () => { void save(true) },
            }),
          }),
          /* 正文 | 助手 分隔线（控制台单面板模式下隐藏） */
          copyConsoleOpen ? null : h(Splitter, {
            className: 'cb-split',
            width: asideW,
            applyWidth: setAsideW,
            min: 200,
            max: 640,
            dir: 'left',
          }),
          /* 浮动加号已移除：挪进上面的「稿件」标题行 */
          notice !== '' ? h('div', { className: 'cb-toast' }, notice) : null,
          mdPreview.renderMenu(),
          h(BoardAssistant, {
            t,
            ctx: props.ctx,
            root,
            /* 板块标记：让文案台用自己独立的会话（2026-11-18 隔离） */
            actionRef: copyAssistRef,
            onStatusChange: setCopyAssistStatus,
            boardKey: 'copy',
            titleKey: 'copyAssistant',
            placeholderKey: 'copyAssistantInput',
            tasks: [],
            getContext: () => {
              if (!doc) return null
              const sel = readSelection()
              const ex = buildContextExcerpt(draft, sel, mdPreview.caretGlobal())
              return {
                docKind: '文案稿件',
                fileTitle: doc.title || vaultTitleOf(doc.path),
                filePath: doc.path,
                status: meta ? meta.status : '草稿',
                words: copyWordCount(draft),
                dirty: doc.text !== draft,
                ...ex,
              }
            },
            canApply: !!doc && doc.readOnly !== true,
            activeRef: doc
              ? { kind: '文案', label: doc.title || vaultTitleOf(doc.path), path: doc.path, words: copyWordCount(draft), dirty: doc.text !== draft }
              : null,

            onApplyText: (applyMode, incoming) => {
              if (!doc || doc.readOnly === true || typeof incoming !== 'string' || incoming.trim() === '') return false
              const textToInsert = incoming.trim()
              const source = draft
              const sel = readSelection()
              let next = source
              let caret = source.length
              if (applyMode === 'replace') {
                if (!sel || sel.end <= sel.start) { flash(t('assistNeedSelection')); return false }
                next = source.slice(0, sel.start) + textToInsert + source.slice(sel.end)
                caret = sel.start + textToInsert.length
              } else if (applyMode === 'insert') {
                const at = sel ? sel.start : Math.max(0, Math.min(mdPreview.caretGlobal(), source.length))
                next = source.slice(0, at) + textToInsert + source.slice(at)
                caret = at + textToInsert.length
              } else {
                const sep = source.trimEnd() === '' ? '' : '\n\n'
                next = source.trimEnd() + sep + textToInsert
                caret = next.length
              }
              mdPreview.pushUndo()
              setDraft(next)
              requestAnimationFrame(() => {
                if (editorRef.current) mdPreview.paint(next, caret)
              })
              flash(t('assistApplied'))
              return true
            },
            onTurnEnd: () => {
              void reload()
              if (!doc) return
              void vaultApiGet('/file?path=' + encodeURIComponent(doc.path)).then((fresh) => {
                if (!fresh || fresh.mtime === doc.mtime) return
                if (doc.text !== draft) return
                const nextText = typeof fresh.text === 'string' ? fresh.text : ''
                setDoc({ ...doc, text: nextText, mtime: fresh.mtime })
                setDraft(nextText)
                flash(t('assistDiskSynced'))
              }).catch(() => {})
            },
            /* 右栏上半区：当前稿件的标题大纲（点条目滚到那一段） */
            outlineCount: outlineItems.filter((item) => item.kind !== 'vol').length,
            outline: (ctx) => h(BoardOutline, {
              t,
              titleKey: 'tocPanel',
              emptyKey: doc === null ? 'tocEmptyNoDoc' : 'tocEmpty',
              items: outlineItems,
              activeId: outlineActive,
              fold: ctx.fold,
              folded: ctx.folded,
              height: ctx.height,
              onToggle: ctx.onToggle,
              onPick: (item) => {
                setOutlineActive(item.id)
                const surface = editorRef.current
                if (!surface) return
                /*
                 * 跳转靠 .md-line 上的 data-line（实时预览每一行都带行号）。
                 * 不用 .vp-read .v-h：单模式化之后普通稿件没有阅读态了。
                 */
                const target = surface.querySelector('.md-line[data-line="' + item.line + '"]')
                if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' })
              },
            }),
            style: copyConsoleOpen ? { display: 'none' } : { width: asideW + 'px' },
          }),
        )
      }
      // ── 写作台：接真实数据（2026-11-17）────────────────────────────────
      //
      // 存法照抄需求定案 §3.4：写作\项目名\ 下
      //   项目.md      只放卷/章/场景结构与 order
      //   正文\0001-*.md   纯正文，一章一文件
      //   人物\ 地点\ 情节线\   设定
      //
      // 三条底线（同文案台 / 素材库）：
      //   1. 磁盘只存 md 原文，编辑器是 contenteditable + 纯文本，绝不 md↔HTML 转换
      //   2. 格式按钮往纯文本插 markdown 标记（** / ## / > / -），不是富文本
      //   3. 粘贴一律降级为纯文本
      //
      // 中栏工具条 7 个按钮全部落地：
      //   正文 / H2 / 引用  → 插 markdown 标记
      //   续写 / 对话        → 把上下文发给右栏助手
      //   大纲               → 把卷章结构汇总发给右栏助手
      //   时间线             → 打开卷章结构面板（只读，来自 项目.md）

      // 图标：纯 SVG path（24×24、stroke 1.6、fill none），不依赖图标字体或外部资源
      const WBG_ICONS = {
        search: ['M10.5 3.5a7 7 0 1 0 .01 14.01A7 7 0 0 0 10.5 3.5Z', 'm20 20-4.2-4.2'],
        caretDown: ['m6 9 6 6 6-6'],
        caretRight: ['m9 6 6 6-6 6'],
        people: ['M12 12.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z', 'M5 20a7 7 0 0 1 14 0'],
        map: ['m9 4 6 2 5-2v14l-5 2-6-2-5 2V6Z', 'M9 4v14M15 6v14'],
        flag: ['M6 21V4h9l-1.5 3.5L15 11H6'],
        pen: ['M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16Z', 'm14 6 4 4'],
        quote: ['M9 7H5v5h4v5H5', 'M19 7h-4v5h4v5h-4'],
        star: ['M12 3v5M12 16v5M4.5 12h5M14.5 12h5', 'm7 7 2.5 2.5M14.5 14.5 17 17M17 7l-2.5 2.5M9.5 14.5 7 17'],
        grid: ['M4 5h16v14H4Z', 'M4 10h16M10 5v14'],
        clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 8v5l3.5 2'],
        checkCircle: ['M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0', 'm8 12.5 2.6 2.6L16 9.5'],
        arrowUp: ['M12 19V5M6 11l6-6 6 6'],
        // Lucide file-text —— 「正文」分区
        fileText: ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M16 13H8', 'M16 17H8'],
        // Lucide layers —— 「设定」分区（设定是多层底稿，不是单篇）
        layers: ['m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z', 'm22 12.5-9.17 4.16a2 2 0 0 1-1.66 0L2 12.5', 'm22 17.5-9.17 4.16a2 2 0 0 1-1.66 0L2 17.5'],
      }

      function WbgIcon(props) {
        let cls = props.small ? 'wbg-ic wbg-ic-sm' : 'wbg-ic'
        if (typeof props.className === 'string' && props.className !== '') cls += ' ' + props.className
        return h(
          'svg',
          { className: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
          (WBG_ICONS[props.name] || []).map((d, index) => h('path', { key: index, d })),
        )
      }
      /** 把正文按行拆成块：h2 / quote 认前面，其余当段落。写作台多认一个「场景分隔」。 */
      /** 写作台分段：长文，三个分隔线当场景切换。 */
      function writeBlocksOf(text) {
        return blocksOf(text, true)
      }

      /** 正文字数：与 Host 侧 write-desk 同一口径（剥掉 markdown 标记）。 */
      function writeWordCount(text) {
        return copyWordCount(text)
      }

      /*
       * 素材库固定分类的图标（2026-11-22 胶囊方案）。
       * 分类名是中文的「图片 / 视频 / 音频 / 笔记 / 电子书」，配一个语义相同的线性图标，
       * 让五个胶囊一眼能分出类型，而不是只能读字。
       */
      function MATERIAL_ICON_OF(name) {
        if (name === '图片') return 'image'
        if (name === '视频') return 'video'
        if (name === '音频') return 'music'
        if (name === '笔记') return 'fileText'
        if (name === '电子书') return 'bookOpen'
        return 'folder'
      }

      // 左栏：搜索 + 项目 / 卷章树 / 设定
      /*
       * 设定分类的图标（2026-11-22 新结构）。
       * 八个固定分类各给一个语义相近的图标，自建分类统一用 flag。
       */
      function SETTING_ICON_OF(kind) {
        if (kind === '人物') return 'people'
        if (kind === '世界地图') return 'map'
        if (kind === '大纲') return 'grid'
        if (kind === '情节线') return 'flag'
        if (kind === '核心冲突设定') return 'star'
        if (kind === '修行体系') return 'book'
        if (kind === '势力结构') return 'layers'
        if (kind === '武器') return 'pen'
        if (kind === '灵感与废案') return 'quote'
        if (kind === '世界背景') return 'quote'
        return 'flag'
      }

      function WritingList(props) {
        const t = props.t

        /* 项目右键菜单（2026-11-18）：删除项目 */
        const [projMenu, setProjMenu] = useState(null)
        /*
         * 卷 / 章 的右键菜单（2026-11-18 大王要求：章上要能重命名和删除，卷同理）。
         * 与 projMenu 分开存：两份菜单的定位与可用项都不一样，
         * 合成一个 state 反而要塞 kind 分支到处判断。
         */
        const [nodeMenu, setNodeMenu] = useState(null)
        /* 正文、设定、人物默认全部收起 */
        const [bodyOpen, setBodyOpen] = useState(false)
        const [settingOpen, setSettingOpen] = useState(false)
        const [charactersOpen, setCharactersOpen] = useState(false)

        /* 点外面 / 按 Esc 关项目右键菜单 */
        useEffect(() => {
          if (!projMenu) return undefined
          const onDown = (event) => {
            const node = event.target
            if (node && typeof node.closest === 'function' && node.closest('.vp-ctxmenu') !== null) return
            setProjMenu(null)
          }
          const onKey = (event) => { if (event.key === 'Escape') setProjMenu(null) }
          document.addEventListener('mousedown', onDown)
          document.addEventListener('keydown', onKey)
          return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
          }
        }, [projMenu])
        /* 点外面 / 按 Esc 关卷章右键菜单 */
        useEffect(() => {
          if (!nodeMenu) return undefined
          const onDown = (event) => {
            const node = event.target
            if (node && typeof node.closest === 'function' && node.closest('.vp-ctxmenu') !== null) return
            setNodeMenu(null)
          }
          const onKey = (event) => { if (event.key === 'Escape') setNodeMenu(null) }
          document.addEventListener('mousedown', onDown)
          document.addEventListener('keydown', onKey)
          return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
          }
        }, [nodeMenu])
        const projects = Array.isArray(props.projects) ? props.projects : []
        const project = props.project
        const query = props.query
        const exists = props.exists === true
        const loading = props.loading === true
        const openVolumes = props.openVolumes || {}
        /* 左栏收起（2026-11-24 大王要求，与文案区同一套）：缩成 30px 窄栏 */
        const volumes = project ? (Array.isArray(project.volumes) ? project.volumes : []) : []
        const settings = project && Array.isArray(project.settings) ? project.settings : []
        /*
         * 设定清单（2026-11-24 大王重做：平铺单文件，不再有分组和子文件）。
         * 新建项目时固定铺 大纲 / 情节线 / 地图 三篇，之后可自建；
         * 每篇就是一个 设定\<分类>.md，path 直接给出来，点一行开一篇。
         */
        const settingTotal = settings.length
        /*
         * 人物清单（2026-11-24 大王新要求：人物单独做板块）。
         * 磁盘上是 人物\<人名>.md，与 正文\ / 设定\ 平级；阵营在 front-matter 里。
         */
        const characters = project && Array.isArray(project.characters) ? project.characters : []
        /*
         * 新建输入行（2026-11-24 大王要求：确认才落盘）。
         * 点 ＋ 不建东西，先在这里摆一行「预填默认名的输入框 + 确定 / 取消」。
         * 故意没有 onBlur 提交 —— 点别处不会偷偷建出来，只有「确定」或回车才算数。
         */
        const createRowFor = (kind, vi, visible) => {
          const item = props.createItem
          if (!visible || !item || item.kind !== kind || item.vi !== vi) return null
          return h(
            'div',
            { className: 'wbg-newitem', key: '__new__' + kind },
            h('input', {
              className: 'wbg-nameinput wbg-newitem-input',
              autoFocus: true,
              value: item.value,
              placeholder: item.placeholder,
              'aria-label': item.placeholder,
              onClick: (event) => event.stopPropagation(),
              onChange: (event) => item.onValue(event.target.value),
              onKeyDown: (event) => {
                event.stopPropagation()
                if (event.key === 'Enter') { event.preventDefault(); item.commit() }
                else if (event.key === 'Escape') { event.preventDefault(); item.cancel() }
              },
            }),
            h('button', {
              type: 'button',
              className: 'wbg-newproj-go',
              onClick: (event) => { event.preventDefault(); event.stopPropagation(); item.commit() },
            }, t('ok')),
            h('button', {
              type: 'button',
              className: 'wbg-newproj-x',
              onClick: (event) => { event.preventDefault(); event.stopPropagation(); item.cancel() },
            }, t('cancel')),
            item.tip !== '' ? h('span', { className: 'wbg-newitem-tip' }, item.tip) : null,
          )
        }
        const characterTotal = characters.length

        /*
         * 收起状态（2026-11-24 大王要求）：整条左栏缩成 30px 窄栏，只留一个展开按钮。
         * 与文案区 .cb-list-fold 同一套观感，左右两侧一致。
         */
        if (props.panelHidden === true) {
          return h(
            'div',
            { className: 'cb-list cb-list-fold', style: props.style },
            h('button', {
              type: 'button',
              className: 'cb-list-rail',
              title: t('panelShow'),
              'aria-label': t('panelShow'),
              onClick: () => { if (typeof props.onTogglePanel === 'function') props.onTogglePanel() },
            },
              h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' }),
              h('span', { className: 'cb-list-rail-t' }, t('writeProjects')),
            ),
          )
        }

        return h(
          'div',
          { className: 'wbg-list', style: props.style },
          /* 搜索框 + 收起左栏按钮同一行（2026-11-24 大王要求：按钮挪到搜索栏右侧） */
          h('div', { className: 'wbg-searchrow' },
            h(
              'div',
              { className: 'wbg-search' },
              h(WbgIcon, { name: 'search', small: true }),
              h('input', {
                className: 'wbg-search-field',
                type: 'text',
                value: query,
                disabled: !project,
                placeholder: project ? ('在《' + (project.title || project.name) + '》内检索…') : '请先选择项目再检索',
                onChange: (event) => props.onQuery(event.target.value),
              }),
              query !== ''
                ? h('button', {
                  type: 'button',
                  className: 'wb-search-clear',
                  title: t('searchClear'),
                  'aria-label': t('searchClear'),
                  onClick: () => props.onQuery(''),
                }, h(BoardIcon, { name: 'x', className: 'wb-ic-xs' }))
                : null,
            ),
            h('button', {
              type: 'button',
              className: 'cb-fold',
              title: t('panelHide'),
              'aria-label': t('panelHide'),
              onClick: () => { if (typeof props.onTogglePanel === 'function') props.onTogglePanel() },
            }, h(BoardIcon, { name: 'panelLeft', className: 'wb-ic' })),
          ),
          /* 标题行「项目」+ 新建加号（2026-11-18：加号从浮动挪进来，与素材库同构） */
          h('div', { className: 'wbg-head' },
            h('span', { className: 'wbg-head-title' }, t('writeProjects')),
            project
              ? h('button', {
                type: 'button',
                className: 'wbg-expand-all',
                onClick: () => {
                  const allOpen = bodyOpen && settingOpen && charactersOpen && volumes.every((_v, idx) => openVolumes[idx] === true)
                  const nextOpen = !allOpen
                  setBodyOpen(nextOpen)
                  setSettingOpen(nextOpen)
                  setCharactersOpen(nextOpen)
                  if (typeof props.onSetAllVolumes === 'function') props.onSetAllVolumes(nextOpen)
                },
              }, (bodyOpen && settingOpen && charactersOpen && volumes.every((_v, idx) => openVolumes[idx] === true)) ? t('vaultCollapseAll') : t('vaultExpandAll'))
              : null,
            h('button', {
              type: 'button',
              className: 'vp-newbtn-round',
              title: t('writeNewProject'),
              'aria-label': t('writeNewProject'),
              onClick: () => { if (typeof props.onCreate === 'function') props.onCreate() },
            }, '＋'),
          ),
          /*
           * 新建项目输入条（2026-11-18 改）：
           * 原来它挂在 WritingBoard 上、position:absolute + bottom:52px，
           * 但没有定位祖先 —— 于是贴到整个窗口底部、水平居中，
           * 离这里点的 ＋ 太远，大王根本注意不到。
           * 现在直接跟在标题行后面走文档流：贴着点击处，不依赖任何坐标测量，
           * 窗口缩放 / 左栏拖宽 / 列表滚动都不会跑位。
           */
          props.newProj
            ? h('div', { className: 'wbg-newproj-bar' },
              h('span', { className: 'wbg-newproj-k' }, t('writeNewProjectPrompt')),
              h('input', {
                className: 'wbg-newproj-input',
                autoFocus: true,
                value: props.newProj.draft,
                placeholder: t('writeNewProjectDefault'),
                onChange: (event) => props.newProj.onDraft(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    props.newProj.commit()
                  } else if (event.key === 'Escape') {
                    props.newProj.cancel()
                  }
                },
              }),
              h('button', {
                type: 'button',
                className: 'wbg-newproj-go',
                onClick: () => props.newProj.commit(),
              }, t('ok')),
              h('button', {
                type: 'button',
                className: 'wbg-newproj-x',
                onClick: () => props.newProj.cancel(),
              }, t('cancel')),
            )
            : null,
          /*
           * 原地改名（2026-11-19 大王要求）：改名不再弹这条输入条，
           * 直接在项目 / 卷 / 章的标题位置画输入框。
           * 这里只留一行错误提示（比如重名失败），不再是个带输入框的浮条。
           */
          props.editProj && props.editProj.tip !== ''
            ? h('div', { className: 'wbg-inline-tip' }, props.editProj.tip)
            : null,
          props.searching === true && project
            ? h('div', { className: 'vp-resultlist wbg-resultlist' },
              props.searchError ? h('div', { className: 'vp-error vp-pad' }, props.searchError) : null,
              !Array.isArray(props.searchResults) || props.searchResults.length === 0
                ? h('div', { className: 'vp-tree-empty vp-pad' }, t('vaultSearchEmpty'))
                : props.searchResults.map((item) => h('button', {
                  key: item.path,
                  type: 'button',
                  className: 'vp-resultrow',
                  title: item.path,
                  onClick: () => { if (typeof props.onPickSearch === 'function') props.onPickSearch(item) },
                },
                  h('span', { className: 'vp-resultname' }, item.name),
                  item.excerpt ? h('span', { className: 'vp-resultexcerpt' }, item.excerpt) : null,
                )),
            )
            : null,
          /*
         * 项目切换（2026-11-18 修）：
         * 只要有项目就显示，放在标题行下方固定位置 ——
         * 原来要 projects.length > 1 才出现，新建第一本书后没有切换入口；
         * 而且它埋在滚动区里，项目多了要翻半天才找到。
         */
          projects.length > 0
            ? h(
              'div',
              { className: 'wbg-projs' },
              projects.map((item) => {
                /*
                 * 原地改名（2026-11-19）：正在改的这本就地换输入框，不弹底部输入条。
                 * 整行换成 div —— <button> 里嵌 <input> 是非法内容模型。
                 */
                const renamingThis = props.editProj
                  && props.editProj.kind === 'rename-project'
                  && props.editProj.path === item.path
                const projCount = h('span', { className: 'wbg-proj-n' }, String(item.scenes))
                if (renamingThis) {
                  return h(
                    'div',
                    {
                      key: item.path,
                      className: 'wbg-proj wbg-proj-edit',
                      'data-active': project && project.path === item.path,
                    },
                    h(BoardIcon, { name: 'bookOpen', className: 'wb-ic wbg-proj-ic' }),
                    h('input', {
                      className: 'wbg-nameinput',
                      autoFocus: true,
                      value: props.editProj.draft,
                      placeholder: props.editProj.placeholder,
                      onFocus: (event) => event.target.select(),
                      onClick: (event) => event.stopPropagation(),
                      onChange: (event) => props.editProj.onDraft(event.target.value),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter') { event.preventDefault(); props.editProj.commit() }
                        else if (event.key === 'Escape') { event.preventDefault(); props.editProj.cancel() }
                      },
                      onBlur: () => props.editProj.commit(),
                    }),
                    projCount,
                  )
                }
                return h(
                  'button',
                  {
                    key: item.path,
                    type: 'button',
                    className: 'wbg-proj',
                    /* 右键删除项目（2026-11-18） */
                    onContextMenu: (event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1920
                      const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 1080
                      setProjMenu({ item, x: Math.min(event.clientX, Math.max(8, vw - 198)), y: Math.min(event.clientY, Math.max(8, vh - 210)) })
                    },
                    'data-active': project && project.path === item.path,
                    onClick: () => props.onProject(item.path),
                    title: item.path,
                  },
                  h(BoardIcon, { name: 'bookOpen', className: 'wb-ic wbg-proj-ic' }),
                  h('span', { className: 'wbg-proj-t' }, item.name),
                  projCount,
                )
              }),
            )
            : null,
          /* 项目右键菜单（2026-11-18 大王要求：写作台项目要能删） */
          projMenu
            ? h(
              'div',
              {
                className: 'vp-ctxmenu',
                style: { left: projMenu.x + 'px', top: projMenu.y + 'px' },
                onMouseDown: (event) => event.stopPropagation(),
                onContextMenu: (event) => event.preventDefault(),
              },
              h('div', { className: 'vp-ctxmenu-h' }, projMenu.item.name),
              /* 改名（2026-11-18 大王要求）：只改 项目.md 里的「书名:」，磁盘目录不动 */
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const item = projMenu.item
                  setProjMenu(null)
                  if (typeof props.onRenameProject === 'function') props.onRenameProject(item)
                },
              }, t('writeRenameProject')),
              /* 复制绝对路径（2026-11-22）：复制项目文件夹的路径 */
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const item = projMenu.item
                  setProjMenu(null)
                  if (typeof props.onCopyPath === 'function') props.onCopyPath(item.path)
                },
              }, t('vaultCopyPath')),
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const item = projMenu.item
                  setProjMenu(null)
                  if (typeof props.onCopyFile === 'function') props.onCopyFile(item.path)
                },
              }, t('vaultCopyFile')),
              /* 打开文件夹（2026-11-24 大王要求）：项目右键开它所在的 写作\ 目录 */
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const item = projMenu.item
                  setProjMenu(null)
                  void openFolderAt(item.path)
                },
              }, t('vaultOpenFolder')),
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item vp-ctxmenu-danger',
                onClick: () => {
                  const item = projMenu.item
                  setProjMenu(null)
                  if (typeof props.onDeleteProject === 'function') props.onDeleteProject(item)
                },
              }, t('vaultDelete')),
            )
            : null,
          /* 卷 / 章 右键菜单（2026-11-18）：重命名 + 删除 */
          nodeMenu
            ? h(
              'div',
              {
                className: 'vp-ctxmenu',
                style: { left: nodeMenu.x + 'px', top: nodeMenu.y + 'px' },
                onMouseDown: (event) => event.stopPropagation(),
                onContextMenu: (event) => event.preventDefault(),
              },
              h('div', { className: 'vp-ctxmenu-h' }, nodeMenu.title),
              !(nodeMenu.kind === 'setting-kind' && nodeMenu.settingRow && nodeMenu.settingRow.fixed === true)
                ? h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const menu = nodeMenu
                  setNodeMenu(null)
                  if (menu.kind === 'volume') {
                    if (typeof props.onRenameVolume === 'function') props.onRenameVolume(menu.vi, menu.title)
                  } else if (menu.kind === 'chapter') {
                    if (typeof props.onRenameChapter === 'function') props.onRenameChapter(menu.vi, menu.ci, menu.title)
                  } else if (menu.kind === 'setting-kind' && typeof props.onRenameSettingKind === 'function') {
                    props.onRenameSettingKind(menu.settingKind)
                  } else if (menu.kind === 'character' && typeof props.onRenameCharacter === 'function') {
                    props.onRenameCharacter(menu.characterRow)
                  }
                },
              }, t(
                nodeMenu.kind === 'volume' ? 'writeRenameVolume'
                  : nodeMenu.kind === 'chapter' ? 'writeRenameChapter'
                    : nodeMenu.kind === 'character' ? 'writeRenameCharacter'
                      : 'writeRenameSettingKind',
              ))
                : null,
              /* 复制绝对路径（2026-11-22）：卷 / 章 / 设定分类 / 设定条目 都支持 */
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const menu = nodeMenu
                  setNodeMenu(null)
                  if (typeof props.onCopyPath === 'function' && typeof menu.path === 'string' && menu.path !== '') props.onCopyPath(menu.path)
                },
              }, t('vaultCopyPath')),
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                disabled: typeof nodeMenu.path !== 'string' || nodeMenu.path === '',
                onClick: () => {
                  const menu = nodeMenu
                  setNodeMenu(null)
                  if (typeof props.onCopyFile === 'function' && typeof menu.path === 'string' && menu.path !== '') props.onCopyFile(menu.path)
                },
              }, t('vaultCopyFile')),
              /* 打开文件夹（2026-11-24 大王要求）：卷 / 章 / 设定 / 人物都支持 */
              h('button', {
                type: 'button',
                className: 'vp-ctxmenu-item',
                onClick: () => {
                  const menu = nodeMenu
                  setNodeMenu(null)
                  /* 还没正文文件的章 path 是空串，退回项目根，别开成库根 */
                  const dir = typeof menu.path === 'string' && menu.path !== '' ? menu.path : (project ? project.path : '')
                  void openFolderAt(dir)
                },
              }, t('vaultOpenFolder')),
              !(nodeMenu.kind === 'setting-kind' && nodeMenu.settingRow && nodeMenu.settingRow.fixed === true)
                ? h('button', {
                  type: 'button',
                  className: 'vp-ctxmenu-item vp-ctxmenu-danger',
                  onClick: () => {
                    const menu = nodeMenu
                    setNodeMenu(null)
                    if (menu.kind === 'volume') {
                      if (typeof props.onDeleteVolume === 'function') props.onDeleteVolume(menu.vi, menu.title)
                    } else if (menu.kind === 'chapter') {
                      if (typeof props.onDeleteChapter === 'function') props.onDeleteChapter(menu.vi, menu.ci, menu.title)
                    } else if (menu.kind === 'setting-kind' && typeof props.onDeleteSettingKind === 'function') {
                      props.onDeleteSettingKind(menu.settingKind)
                    } else if (menu.kind === 'character' && typeof props.onDeleteCharacter === 'function') {
                      props.onDeleteCharacter(menu.characterRow)
                    }
                  },
                }, t('vaultDelete'))
                : null,
            )
            : null,
          h(
            'div',
            { className: 'wbg-scroll' },
            loading ? h('div', { className: 'wbg-hint' }, t('writeLoading')) : null,
            !loading && !exists
              ? h(
                  'div',
                  { className: 'wbg-empty' },
                  h('div', { className: 'wbg-empty-t' }, t('writeNoDir')),
                  h('div', { className: 'wbg-empty-s' }, t('writeNoDirSub')),
                  h('button', { type: 'button', className: 'wbg-empty-btn', onClick: props.onCreate }, t('writeNewProject')),
                )
              : null,
            !loading && exists && projects.length === 0
              ? h(
                  'div',
                  { className: 'wbg-empty' },
                  h('div', { className: 'wbg-empty-t' }, t('writeNoProject')),
                  h('button', { type: 'button', className: 'wbg-empty-btn', onClick: props.onCreate }, t('writeNewProject')),
                )
              : null,
            /*
             * 「正文」分组头（2026-11-24 大王改定：正文是第一个板块）。
             * 样式与「设定」「人物」一致：wbg-vol / wbg-vol-t / wbg-vol-n，
             * 可展开收起，各自的展开态独立。
             * 左栏三段顺序：正文 → 设定 → 人物。
             */
            project
              ? h(
                'div',
                {
                  className: 'wbg-vol wbg-sect',
                  'data-kind': 'body',
                  'data-open': bodyOpen ? 'true' : 'false',
                  role: 'button',
                  tabIndex: 0,
                  title: t('writeBodyGroup'),
                  onClick: () => setBodyOpen((open) => !open),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setBodyOpen((open) => !open)
                    }
                  },
                },
                h(WbgIcon, { name: bodyOpen ? 'caretDown' : 'caretRight', small: true, className: 'wbg-vol-caret' }),
                h(WbgIcon, { name: 'fileText', className: 'wbg-sect-ic' }),
                h('span', { className: 'wbg-vol-t' }, t('writeBodyGroup')),
                h('span', { className: 'wbg-vol-n' }, String(volumes.reduce((sum, v) => sum + (v.chapters || []).length, 0))),
                /*
                 * 「正文」标题行右侧的 ＋ = 在整个项目最后追加一卷（2026-11-18 大王改定）。
                 * 分区标题本身是折叠按钮，所以必须 stopPropagation，否则点 ＋ 会把整区收起来。
                 */
                h('button', {
                  type: 'button',
                  className: 'wbg-vol-add',
                  title: t('writeAddVolumeTip'),
                  'aria-label': t('writeAddVolumeTip'),
                  onClick: (event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    if (typeof props.onAddVolume === 'function') props.onAddVolume()
                  },
                }, '＋'),
              )
              : null,
            /* 新建卷：输入行接在「正文」标题行下面 */
            createRowFor('volume', -1, true),
            bodyOpen ? volumes.map((vol, vi) => {
              const open = openVolumes[vi] === true
              /* 原地改卷名（2026-11-19）：正在改的这一卷把标题换成输入框 */
              const volRenaming = props.editProj
                && props.editProj.kind === 'rename-volume'
                && props.editProj.vi === vi
              return h(
                'div',
                { key: vi },
                h(
                  'div',
                  {
                    className: 'wbg-vol',
                    /* 层级：卷在「正文」分组之下，左缩进 8px 区分父子（2026-11-18） */
                    style: { paddingLeft: '14px' },
                    'data-open': open,
                    role: 'button',
                    tabIndex: 0,
                    onClick: () => props.onToggleVolume(vi),
                    /* 右键改卷名 / 删卷（2026-11-18 大王要求） */
                    onContextMenu: (event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setNodeMenu({
                        kind: 'volume',
                        vi,
                        title: vol.title !== '' ? vol.title : t('writeUntitledVolume'),
                        path: project && vol.dir !== '' ? project.path + '/正文/' + vol.dir : '',
                        x: event.clientX,
                        y: event.clientY,
                      })
                    },
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        props.onToggleVolume(vi)
                      }
                    },
                  },
                  h(WbgIcon, { name: open ? 'caretDown' : 'caretRight', small: true, className: 'wbg-vol-caret' }),
                  volRenaming
                    ? h('input', {
                      className: 'wbg-nameinput wbg-nameinput-vol',
                      autoFocus: true,
                      value: props.editProj.draft,
                      placeholder: props.editProj.placeholder,
                      onFocus: (event) => event.target.select(),
                      /* 卷行整体是 role=button，点输入框不能把卷折叠起来 */
                      onClick: (event) => event.stopPropagation(),
                      onChange: (event) => props.editProj.onDraft(event.target.value),
                      onKeyDown: (event) => {
                        event.stopPropagation()
                        if (event.key === 'Enter') { event.preventDefault(); props.editProj.commit() }
                        else if (event.key === 'Escape') { event.preventDefault(); props.editProj.cancel() }
                      },
                      onBlur: () => props.editProj.commit(),
                    })
                    : h('span', { className: 'wbg-vol-t' }, vol.title !== '' ? vol.title : t('writeUntitledVolume')),
                  h('span', { className: 'wbg-vol-n' }, String((vol.chapters || []).length)),
                  /*
                   * 卷行右侧只留一个 ＋ = 给这一卷加一章（2026-11-18 大王改定）。
                   * 「新建卷」的入口移到了「正文」分区标题行右边 —— 加一卷是项目级操作，
                   * 混在每一行的卷标题后面既重复又容易点错。
                   * 章行不放入口，只在右键菜单里给重命名 / 删除。
                   * stopPropagation：不然点 ＋ 会把卷一起折叠起来。
                   */
                  h('button', {
                    type: 'button',
                    className: 'wbg-vol-add',
                    title: t('writeAddChapterTip'),
                    'aria-label': t('writeAddChapterTip'),
                    onClick: (event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      if (typeof props.onAddChapter === 'function') props.onAddChapter(vi)
                    },
                  }, '＋'),
                ),
                open
                  ? (vol.chapters || []).map((ch, ci) => {
                      /* 原地改章名（2026-11-19）：正在改的这一章把标题换成输入框 */
                      const chRenaming = props.editProj
                        && props.editProj.kind === 'rename-chapter'
                        && props.editProj.vi === vi
                        && props.editProj.ci === ci
                      return h(
                        'div',
                        {
                          key: ci,
                          className: 'wbg-ch',
                          'data-active': project && props.activeFile === ch.file,
                          role: 'button',
                          tabIndex: 0,
                          title: ch.file ? ch.file : t('writeNoBodyYet'),
                          onClick: () => {
                            /* 2026-11-18：没正文文件的章也能点，点开自动补文件（见 openChapter） */
                            props.onOpenChapter(ch, vi, ci)
                          },
                          onContextMenu: (event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            setNodeMenu({
                              kind: 'chapter',
                              vi,
                              ci,
                              title: ch.title !== '' ? ch.title : t('writeUntitledChapter'),
                              path: project && ch.file !== '' ? project.path + '/正文/' + ch.file : '',
                              x: event.clientX,
                              y: event.clientY,
                            })
                          },
                        },
                        h('span', { className: 'wbg-ch-n' }, ('0' + (ci + 1)).slice(-2)),
                        chRenaming
                          ? h('input', {
                            className: 'wbg-nameinput wbg-nameinput-ch',
                            autoFocus: true,
                            value: props.editProj.draft,
                            placeholder: props.editProj.placeholder,
                            onFocus: (event) => event.target.select(),
                            onClick: (event) => event.stopPropagation(),
                            onChange: (event) => props.editProj.onDraft(event.target.value),
                            onKeyDown: (event) => {
                              event.stopPropagation()
                              if (event.key === 'Enter') { event.preventDefault(); props.editProj.commit() }
                              else if (event.key === 'Escape') { event.preventDefault(); props.editProj.cancel() }
                            },
                            onBlur: () => props.editProj.commit(),
                          })
                          : h('span', { className: 'wbg-ch-t' }, ch.title !== '' ? ch.title : t('writeUntitledChapter')),
                        h('span', { className: 'wbg-ch-w' }, ch.file ? String(ch.words || 0) : '—'),
                      )
                    })
                  : null,
                /* 新建章：输入行接在这一卷的最后一行下面 */
                createRowFor('chapter', vi, open),
              )
            }) : null,
            project
              ? h('div', { className: 'wbg-sep' })
              : null,
            /*
             * 设定（2026-11-24 大王重做：平铺单文件，不要再分组和子文件）。
             *
             * 大王原话：「写作区的设定板块重做，不要分组和子文件了。新建项目的时候
             * 固定的设定子文件为，大纲、情节线，地图。」
             */
            project
              ? h(
                  'div',
                  {
                    className: 'wbg-vol wbg-sect',
                    'data-kind': 'setting',
                    'data-open': settingOpen ? 'true' : 'false',
                    role: 'button',
                    tabIndex: 0,
                    title: t('writeSettings'),
                    onClick: () => setSettingOpen((open) => !open),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setSettingOpen((open) => !open)
                      }
                    },
                  },
                  h(WbgIcon, { name: settingOpen ? 'caretDown' : 'caretRight', small: true, className: 'wbg-vol-caret' }),
                  h(WbgIcon, { name: 'layers', className: 'wbg-sect-ic' }),
                  h('span', { className: 'wbg-vol-t' }, t('writeSettings')),
                  h('span', { className: 'wbg-vol-n' }, String(settingTotal)),
                  /*
                   * 新建设定分类（2026-11-24 大王要求：确认才落盘）。
                   * 点 ＋ 只在下面摆一行输入框（预填「新分类」），点确定 / 回车才建文件。
                   * stopPropagation 否则点 ＋ 会把整个设定区折叠起来。
                   */
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'wbg-vol-add',
                      title: t('writeAddSettingKindTip'),
                      'aria-label': t('writeAddSettingKindTip'),
                      onClick: (event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        if (typeof props.onAddSettingKind === 'function') props.onAddSettingKind()
                      },
                    },
                    '＋',
                  ),
                )
              : null,
            project
              ? (settingOpen
                ? settings.map((row) => {
                  const kind = row.kind
                  const activePath = typeof props.activeSettingPath === 'string' ? props.activeSettingPath : ''
                  const kindActive = activePath !== '' && activePath === row.path
                  /* 原地改分类名（2026-11-19 起的做法，设定沿用）：这一行变输入框 */
                  const kindRenaming = props.editProj
                    && props.editProj.kind === 'rename-setting-kind'
                    && props.editProj.settingKind === kind
                  return h(
                    'div',
                    {
                      key: row.path,
                      className: row.fixed === true ? 'wbg-set wbg-set-sole wbg-set-core' : 'wbg-set wbg-set-sole',
                      'data-fixed': row.fixed === true ? 'true' : 'false',
                      'data-active': kindActive ? 'true' : 'false',
                      role: 'button',
                      tabIndex: 0,
                      title: row.path,
                      onClick: () => {
                        if (typeof props.onOpenSetting === 'function') props.onOpenSetting(row)
                      },
                      onKeyDown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          if (typeof props.onOpenSetting === 'function') props.onOpenSetting(row)
                        }
                      },
                      onContextMenu: (event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        setNodeMenu({
                          kind: 'setting-kind',
                          settingKind: kind,
                          settingRow: row,
                          title: kind,
                          path: row.path,
                          x: event.clientX,
                          y: event.clientY,
                        })
                      },
                    },
                    h(WbgIcon, { name: SETTING_ICON_OF(kind), className: 'wbg-set-ic' }),
                    h('div', { className: 'wbg-set-t' },
                      kindRenaming
                        ? h('input', {
                          className: 'wbg-nameinput wbg-setk-input',
                          autoFocus: true,
                          value: props.editProj.draft,
                          onFocus: (event) => event.target.select(),
                          onClick: (event) => event.stopPropagation(),
                          onChange: (event) => props.editProj.onDraft(event.target.value),
                          onKeyDown: (event) => {
                            event.stopPropagation()
                            if (event.key === 'Enter') { event.preventDefault(); props.editProj.commit() } else if (event.key === 'Escape') { event.preventDefault(); props.editProj.cancel() }
                          },
                          onBlur: () => props.editProj.commit(),
                        })
                        : h(Fragment, null,
                          h('b', null, kind),
                          row.fixed === true ? h('span', { className: 'wbg-core-tag' }, '核心') : null,
                        ),
                    ),
                    h('span', { className: 'wbg-set-w' }, row.words + ' ' + t('writeWordUnit')),
                  )
                })
                : null)
              : null,
            /* 新建设定分类：输入行接在设定列表最后一行下面 */
            createRowFor('setting', -1, settingOpen),
            project
              ? h('div', { className: 'wbg-sep' })
              : null,
            /*
             * 人物（2026-11-24 大王新要求：人物单独做板块）。
             *
             * 大王原话：「人物单独做板块，板块位置调整，正文改为第一个板块，
             * 然后是设定，最后人物。」
             *
             * 磁盘上是一人一篇：人物\<人名>.md，与 正文\ / 设定\ 平级。
             * 阵营写在 front-matter 里，这里显示在行尾当小字标签。
             */
            project
              ? h(
                'div',
                {
                  className: 'wbg-vol wbg-sect',
                  'data-kind': 'character',
                  'data-open': charactersOpen ? 'true' : 'false',
                  role: 'button',
                  tabIndex: 0,
                  title: t('writeCharacters'),
                  onClick: () => setCharactersOpen((open) => !open),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setCharactersOpen((open) => !open)
                    }
                  },
                },
                h(WbgIcon, { name: charactersOpen ? 'caretDown' : 'caretRight', small: true, className: 'wbg-vol-caret' }),
                h(WbgIcon, { name: 'people', className: 'wbg-sect-ic' }),
                h('span', { className: 'wbg-vol-t' }, t('writeCharacters')),
                h('span', { className: 'wbg-vol-n' }, String(characterTotal)),
                h('button', {
                  type: 'button',
                  className: 'wbg-vol-add',
                  title: t('writeAddCharacterTip'),
                  'aria-label': t('writeAddCharacterTip'),
                  onClick: (event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    if (typeof props.onAddCharacter === 'function') props.onAddCharacter()
                  },
                }, '＋'),
              )
              : null,
            charactersOpen ? characters.map((row) => {
              const activePath = typeof props.activeSettingPath === 'string' ? props.activeSettingPath : ''
              const rowActive = activePath !== '' && activePath === row.path
              const rowRenaming = props.editProj
                && props.editProj.kind === 'rename-character'
                && props.editProj.characterName === row.name
              return h(
                'div',
                {
                  key: row.path,
                  className: 'wbg-set wbg-set-sole',
                  'data-active': rowActive ? 'true' : 'false',
                  role: 'button',
                  tabIndex: 0,
                  title: row.path,
                  onClick: () => {
                    if (typeof props.onOpenCharacter === 'function') props.onOpenCharacter(row)
                  },
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      if (typeof props.onOpenCharacter === 'function') props.onOpenCharacter(row)
                    }
                  },
                  onContextMenu: (event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    setNodeMenu({
                      kind: 'character',
                      characterRow: row,
                      title: row.title,
                      path: row.path,
                      x: event.clientX,
                      y: event.clientY,
                    })
                  },
                },
                h(WbgIcon, { name: 'people', className: 'wbg-set-ic' }),
                h('div', { className: 'wbg-set-t' },
                  rowRenaming
                    ? h('input', {
                      className: 'wbg-nameinput wbg-setk-input',
                      autoFocus: true,
                      value: props.editProj.draft,
                      onFocus: (event) => event.target.select(),
                      onClick: (event) => event.stopPropagation(),
                      onChange: (event) => props.editProj.onDraft(event.target.value),
                      onKeyDown: (event) => {
                        event.stopPropagation()
                        if (event.key === 'Enter') { event.preventDefault(); props.editProj.commit() } else if (event.key === 'Escape') { event.preventDefault(); props.editProj.cancel() }
                      },
                      onBlur: () => props.editProj.commit(),
                    })
                    : h(Fragment, null,
                      h('b', null, row.title),
                      row.role ? h('span', { className: 'wbg-role-tag', 'data-role': row.role }, row.role) : null,
                    ),
                ),
                h('span', { className: row.camp !== '' ? 'wbg-set-w wbg-set-camp' : 'wbg-set-w' },
                  row.camp !== '' ? row.camp : row.words + ' ' + t('writeWordUnit'),
                ),
              )
            }) : null,
            /* 新建人物：输入行接在人物列表最后一行下面 */
            createRowFor('character', -1, charactersOpen),
          ),
        )
      }

      // 中栏：标题 / 元信息 / 工具条 / 正文 / 底部状态
      function WritingDoc(props) {
        const t = props.t
        const file = props.file
        /* 阅读设置（2026-11-18）：外层容器用 */
        const reader = props.reader || {}

        // 没打开正文：给空状态
        if (!file) {
          return h(
            'div',
          {
            /* 同文案台：.dn-reader 包住整个文档区，纸面才统一（2026-11-18） */
            className: 'dn-reader wbg-doc',
            'data-rt-bg': reader.bg,
            'data-rf-font': reader.font,
            style: {
              '--dn-reader-size': (reader.fontSize || 14) + 'px',
              '--dn-reader-line': String(reader.line || 1.9),
            },
          },
            h(
              'div',
              { className: 'wbg-empty-doc' },
              h('div', { className: 'wbg-empty-icon' }, h(BoardIcon, { name: 'bookOpen', className: 'wb-ic-lg' })),
              h('h2', { className: 'wbg-empty-title' }, props.project ? t('writePickChapter') : t('writePickProject')),
              h('div', { className: 'wbg-empty-sub' }, t('writePickChapterSub')),
            ),
          )
        }

        const blocks = writeBlocksOf(file.text)
        const words = writeWordCount(file.text)

        return h(
          'div',
          {
            className: 'dn-reader wbg-doc',
            'data-rt-bg': reader.bg,
            'data-rf-font': reader.font,
            style: {
              '--dn-reader-size': (reader.fontSize || 14) + 'px',
              '--dn-reader-line': String(reader.line || 1.85),
            },
          },
          h(
            'div',
            { className: 'wbg-doc-head' },
            props.titleEdit
              ? h('input', {
                  className: 'wbg-doc-title-input',
                  autoFocus: true,
                  value: props.titleEdit.value,
                  onChange: (event) => props.onTitleChange(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void props.onTitleCommit()
                    } else if (event.key === 'Escape') {
                      props.onTitleCancel()
                    }
                  },
                  onBlur: () => void props.onTitleCommit(),
                })
              : h(
                  'h1',
                  {
                    className: 'wbg-doc-title',
                    'data-renamable': props.mode === 'edit' ? 'true' : 'false',
                    onClick: () => {
                      if (props.mode === 'edit') props.onTitleStart()
                    },
                  },
                  file.title,
                  props.isCharacterDoc && props.characterRole
                    ? h('span', { className: 'wbg-role-tag wbg-role-tag-lg', 'data-role': props.characterRole }, props.characterRole)
                    : null,
                ),
            h(
              'div',
              { className: 'wbg-doc-meta' },
              props.isCharacterDoc
                ? h('label', { className: 'wbg-role-picker' },
                  h('span', { className: 'wbg-role-picker-k' }, '人物定位'),
                  h('select', {
                    className: 'wbg-role-select',
                    value: props.characterRole || '',
                    onChange: (event) => {
                      if (typeof props.onChangeCharacterRole === 'function') props.onChangeCharacterRole(event.target.value)
                    },
                  },
                    h('option', { value: '' }, '未设置'),
                    ['主角', '重要配角', '配角', '反派', '路人'].map((r) => h('option', { key: r, value: r }, r)),
                  ),
                )
                : null,
              h('span', { className: 'wbg-dn-spacer' }),
              /* 只读文件标一下（2026-11-23 大王要求） */
              file.readOnly === true ? h(ReadOnlyBadge, { t }) : null,
            ),
          /* 写作台格式工具条：2026-11-18 需求6 —— 格式按钮全部去掉，
             阅读按钮由下面的 ReaderBar 独占一行方框 */
          ),
          /* 阅读栏（2026-11-18 照搬素材库 .vpb-bar）：与文案台、素材库三条工具条同构 */
          h(ReaderBar, {
            t,
            hasDoc: true,
            /* 字数只在文档底部显示（2026-11-18 合并到一处） */
            infoText: '',
            saveState: props.saveState,
            onFind: () => props.onFind(),
            onCopy: () => props.onCopyAll(),
            onReader: (cfg) => props.onReader(cfg),
            /* 历史版本（2026-11-19）：按当前正文路径取快照列表 */
            docPath: file.path,
            onRestored: () => props.onReloadDoc(file.path),
            onInsertImage: file.readOnly === true ? undefined : () => props.onInsertImage?.(),
            onAutoFormat: file.readOnly === true ? undefined : () => props.onAutoFormat?.(),
          }),
          props.mode === 'read'
            ? h(
                'div',
                { className: 'wbg-prose', onClick: onReadHeadingClick },
                blocks.map((block, index) => {
                  if (block.t === 'sep') return h('div', { key: index, className: 'wbg-scene-sep' }, '◆')
                  if (/^h[1-6]$/.test(block.t)) return h(block.t, { key: index, className: 'md-read-' + block.t }, block.text)
                  if (block.t === 'quote') return h('p', { key: index, className: 'wbg-p-quote' }, block.text)
                  return h('p', { key: index }, block.text)
                }),
              )
            : h('div', { className: 'wbg-edit-wrap' }, props.editor),
          h(
            'div',
            { className: 'wbg-doc-foot' },
            h('span', null, h('b', null, String(words)), ' ' + t('writeWordUnit')),
            h('span', null, t('writeFootParas') + ' ', h('b', null, String(blocks.filter((b) => b.t !== 'sep').length))),
            h('span', null, t('copyMinutesPrefix'), h('b', null, String(Math.max(1, Math.round(words / 320)))), t('copyMinutesUnit')),
            h(
              'div',
              { className: 'wbg-foot-right' },
              props.error !== ''
                ? h('span', { className: 'wbg-foot-err' }, props.error)
                : h(WbgIcon, { name: 'checkCircle', small: true }),
              h('span', null, props.saveState === 'saving'
                ? t('writeSaving')
                : props.dirty
                  ? t('writeDirty')
                  : t('writeSaved')),
            ),
          ),
        )
      }

// 右栏：写作助手（只此一块）
      function WritingBoard(props) {
        const t = props.t
        const root = typeof props.root === 'string' ? props.root : ''

        const [projects, setProjects] = useState([])
        const [exists, setExists] = useState(false)
        const [loading, setLoading] = useState(true)
        const [query, setQuery] = useState('')
        const [writeSearching, setWriteSearching] = useState(false)
        const [writeSearchResults, setWriteSearchResults] = useState([])
        const [writeSearchError, setWriteSearchError] = useState('')
        const writeSearchTimer = useRef(null)
        const writeSearchSeq = useRef(0)
        useEffect(() => () => { if (writeSearchTimer.current !== null) clearTimeout(writeSearchTimer.current) }, [])
        const [activeProject, setActiveProject] = useState('')
        const [project, setProject] = useState(null)
        /* 需求5：从内存恢复上次选中的项目与文件 */
        const [activeFile, setActiveFile] = useState(() => BOARD_MEMO.write.activeFile || '')
        /* 需求5：选中的文件写回内存 */
        useEffect(() => { BOARD_MEMO.write.activeFile = activeFile }, [activeFile])
        /* 当前项目写回内存（切到工作台外再切回来要重开它） */
        useEffect(() => {
          BOARD_MEMO.write.activeProject = activeProject
        }, [activeProject])
        useEffect(() => {
          let alive = true
          if (!project || typeof project.path !== 'string' || project.path === '') {
            setPipelineState({ confirmed: {} })
            return () => { alive = false }
          }
          const progPath = project.path.replace(/[\\/]+$/, '') + '/设定/00-创作进度.json'
          void vaultApiGet('/file?path=' + encodeURIComponent(progPath)).then((res) => {
            if (!alive || !res || typeof res.text !== 'string') return
            try {
              const parsed = JSON.parse(res.text)
              if (parsed && typeof parsed === 'object') setPipelineState({ confirmed: parsed.confirmed && typeof parsed.confirmed === 'object' ? parsed.confirmed : {} })
            } catch {}
          }).catch(() => {
            if (alive) setPipelineState({ confirmed: {} })
          })
          return () => { alive = false }
        }, [project && project.path])
        const [file, setFile] = useState(null)
        /* 目录里当前高亮的那一条（2026-11-25：与文案区同构，点目录时点亮） */
        const [outlineActive, setOutlineActive] = useState('')
        const [draft, setDraft] = useState('')
        /* 图片缓存戳（2026-11-24 粘贴图片）：重传同名图片时靠它刷掉浏览器缓存。 */
        const [imageTick, setImageTick] = useState(0)
        /* 图片行的地址解析：传当前正文路径，相对路径按它的目录算。 */
        const docImageSrc = previewImageSrcOf(file ? file.path : '', imageTick)
        /* 阅读设置副本（2026-11-18）：ReaderBar 回调上来，应用到正文 */
        const [readerCfg, setReaderCfg] = useState({ fontSize: 14, font: '', line: 1.85, bg: '' })
        /* 单模式（2026-11-23）：普通正文恒为编辑态，只读电子书才走阅读态。 */
        const mode = file !== null && file.readOnly === true ? 'read' : 'edit'
        const [saveState, setSaveState] = useState('idle')
        const [error, setError] = useState('')
        const [notice, setNotice] = useState('')
        const [openVolumes, setOpenVolumes] = useState({})
        const [localConsoleOpen, setLocalConsoleOpen] = useState(false)
        const consoleOpen = typeof props.consoleOpen === 'boolean' ? props.consoleOpen : localConsoleOpen
        const setConsoleOpen = (next) => {
          const resolved = typeof next === 'function' ? next(consoleOpen) : Boolean(next)
          if (typeof props.onSetConsoleOpen === 'function') props.onSetConsoleOpen(resolved)
          else setLocalConsoleOpen(resolved)
        }
        const [pipelineState, setPipelineState] = useState({ confirmed: {} })
        const assistantRef = useRef(null)
        const [assistantStatus, setAssistantStatus] = useState({ sessionId: '', busy: false, running: false, pendingInfo: null })
        const [subagentData, setSubagentData] = useState({ lead: { active: false, phase: 'idle', toolName: '' }, agents: [], events: [] })
        const consoleOpenRef = useRef(consoleOpen)
        consoleOpenRef.current = consoleOpen
        const dispatchToAssistant = (promptText) => {
          if (!assistantRef.current || typeof assistantRef.current.fill !== 'function') {
            flash('写作助手尚未就绪，请先选中一个项目')
            return
          }
          setConsoleOpen(false)
          assistantRef.current.fill(promptText)
          flash('已填入写作助手输入框，修改或补充后即可发送')
        }
        const refreshSubagents = async (sid) => {
          const id = typeof sid === 'string' ? sid : assistantStatus.sessionId
          if (!id) {
            setSubagentData({ lead: { active: false, phase: 'idle', toolName: '' }, agents: [], events: [] })
            return
          }
          try {
            const res = await vaultApiGet('/studio-subagents?session=' + encodeURIComponent(id))
            if (res && typeof res === 'object') setSubagentData(res)
          } catch {}
        }
        useEffect(() => {
          if (!consoleOpen) return undefined
          void refreshSubagents(assistantStatus.sessionId)
          if (!assistantStatus.sessionId) return undefined
          const timer = setInterval(() => { void refreshSubagents(assistantStatus.sessionId) }, assistantStatus.busy ? 1500 : 5000)
          return () => clearInterval(timer)
        }, [consoleOpen, assistantStatus.sessionId, assistantStatus.busy])
        /*
         * 设定（2026-11-24 重做）已改成平铺单文件，不再需要「分类展开态」。
         */
        /* AI 请求进行中：防止连点把同一条续写发两次 */
        const [aiBusy, setAiBusy] = useState(false)
        /*
         * 切到工作台外再切回来（2026-11-19 大王要求）：主面板 main 是 keyed
         * slot，切到会话页时整个工作台被卸载，阅读/编辑模式与正文滚动位置都会丢。
         * 这里把它们写回内存，重新挂载时再还原。
         */
        useScrollMemo(BOARD_MEMO.write, '.wbg-editor-surface', file ? file.path : '')
        /* 三块区域宽度（2026-11-18 可拖宽；2026-11-26 持久化到 localStorage） */
        const [listW, setListW] = useState(() => {
          try {
            const v = Number(window.localStorage.getItem('dsh-notes:writeListW'))
            return Number.isFinite(v) && v > 0 ? Math.min(460, Math.max(160, v)) : 240
          } catch { return 240 }
        })
        const [asideW, setAsideW] = useState(() => {
          try {
            const v = Number(window.localStorage.getItem('dsh-notes:writeAsideW'))
            return Number.isFinite(v) && v > 0 ? Math.min(640, Math.max(200, v)) : 268
          } catch { return 268 }
        })
        useEffect(() => {
          try { window.localStorage.setItem('dsh-notes:writeListW', String(listW)) } catch {}
        }, [listW])
        useEffect(() => {
          try { window.localStorage.setItem('dsh-notes:writeAsideW', String(asideW)) } catch {}
        }, [asideW])
        /* 左栏收起（2026-11-24 大王要求，与文案区同一套）：整条缩成 30px 窄栏 */
        const [headHidden, setHeadHidden] = useState(false)
        /* 新建项目的自绘输入条（不用 window.prompt：Electron 不支持） */
        const [newProjectOpen, setNewProjectOpen] = useState(false)
        const [projectDraft, setProjectDraft] = useState('')
        /*
         * 新建输入行（2026-11-24 大王要求：确认才落盘）。
         * 形如 { kind, vi, value, placeholder, tip }：kind 取 'volume' | 'chapter'
         * | 'setting' | 'character'（项目走上面那套 newProjectOpen）；vi 用来把
         * 「给哪一卷加章」的输入行挂到那一卷下面。
         */
        const [createItem, setCreateItem] = useState(null)
        /*
         * 结构编辑输入条（2026-11-18 大王需求：项目/卷/章 都要能改名，卷章要能加）。
         *
         * 复用「新建项目」那套输入条形态：editPrompt 描述要做什么，editDraft 存正在打的字。
         * kind 取值：
         *   'rename-project' | 'rename-volume' | 'rename-chapter'
         *   （新建卷 / 新建章 / 设定分类 / 人物都不走这里 —— 它们走 createItem 那套确认制）
         * 同一时刻只会有一个输入条，所以共用一个 state 就够。
         */
        const [editPrompt, setEditPrompt] = useState(null)
        const [editDraft, setEditDraft] = useState('')
        const [editTip, setEditTip] = useState('')

        const editorRef = useRef(null)
        const noticeTimer = useRef(null)
        const saveTimer = useRef(null)

        const flash = (text) => {
          setNotice(text)
          if (noticeTimer.current) clearTimeout(noticeTimer.current)
          noticeTimer.current = setTimeout(() => {
            noticeTimer.current = null
            setNotice('')
          }, 1800)
        }

        /**
         * 复制绝对路径（2026-11-22 大王要求：入口从标题行按钮挪进左栏右键菜单）。
         * 项目 / 卷 / 章 / 设定分类 / 设定条目 都只传「相对库根的路径」进来。
         */
        const copyRelPath = async (relPath) => {
          if (typeof relPath !== 'string' || relPath === '') return
          const ok = await writeClipboard(absolutePathOf(root, relPath))
          if (ok) flash(t('vaultPathCopied'))
        }
        const copyRelFile = async (relPath) => {
          if (typeof relPath !== 'string' || relPath === '') return
          try {
            await copyFileToSystemClipboard(relPath)
            flash(t('vaultFileCopied'))
          } catch (err) {
            flash(t('vaultCopyFileFailed') + messageOf(err))
          }
        }

        const seenWriteTick = useRef(props.refreshTick === undefined ? 0 : props.refreshTick)
        useEffect(() => {
          const tick = props.refreshTick === undefined ? 0 : props.refreshTick
          if (tick === seenWriteTick.current) return
          seenWriteTick.current = tick
          void reloadProjects()
          if (activeProject !== '') void loadProject(activeProject, { keepOpen: true })
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [props.refreshTick])

        const lastWriteFocusRef = useRef(0)
        useEffect(() => {
          const onFocus = () => {
            if (props.hidden === true) return
            const now = Date.now()
            if (now - lastWriteFocusRef.current < 3000) return
            lastWriteFocusRef.current = now
            void reloadProjects()
          }
          window.addEventListener('focus', onFocus)
          return () => window.removeEventListener('focus', onFocus)
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [props.hidden, root])

        // 项目清单
        const reloadProjects = async () => {
          if (root === '') {
            setProjects([])
            setExists(false)
            setLoading(false)
            return []
          }
          setLoading(true)
          try {
            const data = await vaultApiGet('/write-list')
            const rows = Array.isArray(data.projects) ? data.projects : []
            setProjects(rows)
            setExists(data.exists === true)
            setError('')
            return rows
          } catch (err) {
            setProjects([])
            setExists(false)
            setError(t('writeLoadFailed') + messageOf(err))
            return []
          } finally {
            setLoading(false)
          }
        }

        /**
         * 删除项目（2026-11-18 大王要求：写作台项目要能删）。
         *
         * 项目就是一个目录（写作\项目名\），所以走 /delete 移入回收站，
         * 不直接 rm —— 误删还能从回收站找回。
         */
        const deleteProject = async (item) => {
          if (!item || typeof item.path !== 'string') return
          const name = item.name || item.path
          if (!(await confirmDialog(t('writeDeleteConfirm') + name + '？\n' + t('writeDeleteConfirmSub'), { danger: true }))) return
          try {
            await vaultApiPost('/delete', { path: item.path })
            if (root !== '' && item.path !== '') {
              void vaultApiPost('/studio-binding', { root: root + '::write::' + item.path, sessionId: '' }).catch(() => {})
            }
            clearLastWriteProject(root, item.path)
            /* 删的是当前打开的项目 → 清空右栏，别显示已删的内容 */
            if (project && project.path === item.path) {
              setProject(null)
              setFile(null)
              setActiveFile('')
              setActiveProject('')
            }
            await reloadProjects()
            flash(t('writeProjectDeleted'))
          } catch (err) {
            flash(t('writeDeleteFailed') + messageOf(err))
          }
        }

        /*
         * 删卷 / 删章（2026-11-18 大王要求：章上要有删除）。
         * 与删项目不同 —— 这里只从 项目.md 摘掉结构行，并把对应正文文件丢进回收站，
         * 不做整目录删除；走的是 Host 的 /write-del-volume 与 /write-del-chapter。
         * 走统一确认弹层与删项目保持一致（工作台里其它危险操作都是这个做法）。
         */
        const deleteVolume = async (vi, title) => {
          if (!project || !Number.isInteger(vi)) return
          const name = title !== '' && title !== undefined ? title : t('writeUntitledVolume')
          if (!(await confirmDialog(
            t('writeDeleteVolumeConfirm') + name + '？\n' + t('writeDeleteVolumeSub'),
            { danger: true },
          ))) return
          try {
            const delVol = project.volumes && project.volumes[vi]
            await vaultApiPost('/write-del-volume', { path: project.path, volumeIndex: vi })
            if (delVol && delVol.dir && activeFile.startsWith(delVol.dir + '/')) {
              setFile(null)
              setActiveFile('')
              setDraft('')
            }
            await loadProject(project.path, { keepOpen: true })
            await reloadProjects()
            flash(t('writeVolumeDeleted'))
          } catch (err) {
            flash(t('writeDeleteFailed') + messageOf(err))
          }
        }

        /*
         * 新建（2026-11-24 大王重做：每一次新建都要确认和取消，确认才落盘）。
         *
         * 大王原话：「你在每一次新建这里做个确认和取消吧，所有新建项目、文件夹、
         * 文件都要确认才落盘。设计所有板块和区」
         *
         * 所以点 ＋ 不再直接建东西 —— 先在左栏原地摆一行输入框（预填默认名），
         * 用户点「确定」或按回车才发请求；点「取消」、按 Esc、或者把名字清空，
         * 磁盘上一个字节都不写。原来「一键建完再进改名态」那套全部撤掉：
         * 建完再改名等于先落盘一个错名字，正是大王要避免的。
         */
        const openCreate = (kind, vi, value) => {
          if (!project) {
            setError(t('writePickProject'))
            return
          }
          const placeholderOf = {
            volume: t('writeVolumeNamePrompt'),
            chapter: t('writeChapterNamePrompt'),
            setting: t('writeSettingKindDefault'),
            character: t('writeCharacterDefault'),
          }
          setError('')
          setCreateItem({ kind, vi, value, placeholder: placeholderOf[kind] || '', tip: '' })
        }

        const closeCreate = () => setCreateItem(null)

        const commitCreateItem = async () => {
          if (createItem === null || !project) return
          const kind = createItem.kind
          const typed = String(createItem.value || '').trim()
          /* 名字为空 = 什么都不建（与素材区 / 文案区同一个防呆口径） */
          if (typed === '') { setCreateItem(null); return }
          try {
            if (kind === 'volume') {
              await vaultApiPost('/write-add-volume', {
                path: project.path,
                afterIndex: -1,
                title: typed,
              })
              flash(t('writeVolumeAdded'))
            } else if (kind === 'chapter') {
              await vaultApiPost('/write-add-chapter', {
                path: project.path,
                volumeIndex: createItem.vi,
                title: typed,
              })
              flash(t('writeChapterAdded'))
            } else if (kind === 'setting') {
              await vaultApiPost('/write-add-setting-kind', { path: project.path, kind: typed })
              flash(t('writeSettingKindAdded'))
            } else if (kind === 'character') {
              await vaultApiPost('/write-add-character', { path: project.path, title: typed })
              flash(t('writeCharacterAdded'))
            }
            setCreateItem(null)
            await loadProject(project.path, { keepOpen: true })
            await reloadProjects()
          } catch (err) {
            /* 失败就把输入框留着（附一行原因），用户改个名字就能重试 */
            setCreateItem({ ...createItem, tip: messageOf(err) })
          }
        }

        /* 中文数字（1~99）：只用来预填「第一卷」「第一章」这种默认名 */
        const cnNumOf = (n) => {
          const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
          if (!Number.isInteger(n) || n <= 0) return String(n)
          if (n < 10) return digits[n]
          if (n < 20) return '十' + (n % 10 === 0 ? '' : digits[n % 10])
          const tens = Math.floor(n / 10)
          return digits[tens] + '十' + (n % 10 === 0 ? '' : digits[n % 10])
        }

        const namedVolumes = () => (project && Array.isArray(project.volumes) ? project.volumes : [])

        const openCreateVolume = () => {
          const n = namedVolumes().filter((row) => row.dir !== '').length + 1
          openCreate('volume', -1, '第' + cnNumOf(n) + '卷')
        }

        const openCreateChapter = (vi) => {
          const vol = namedVolumes()[vi]
          const n = (vol && Array.isArray(vol.chapters) ? vol.chapters.length : 0) + 1
          openCreate('chapter', vi, '第' + cnNumOf(n) + '章')
        }

        const openCreateSetting = () => openCreate('setting', -1, t('writeSettingKindDefault'))

        const openCreateCharacter = () => openCreate('character', -1, t('writeCharacterDefault'))

        const deleteChapter = async (vi, ci, title) => {
          if (!project || !Number.isInteger(vi) || !Number.isInteger(ci)) return
          const name = title !== '' && title !== undefined ? title : t('writeUntitledChapter')
          if (!(await confirmDialog(
            t('writeDeleteChapterConfirm') + name + '？\n' + t('writeDeleteChapterSub'),
            { danger: true },
          ))) return
          try {
            await vaultApiPost('/write-del-chapter', {
              path: project.path,
              volumeIndex: vi,
              chapterIndex: ci,
            })
            /* 删的正好是当前打开的这一章 → 清空右栏，别继续显示已删的内容 */
            if (file && activeFile !== '') {
              const kept = project.volumes && project.volumes[vi]
              const row = kept && kept.chapters ? kept.chapters[ci] : null
              if (row && row.file && activeFile.indexOf(row.file) >= 0) {
                setFile(null)
                setActiveFile('')
                setDraft('')
              }
            }
            await loadProject(project.path, { keepOpen: true })
            await reloadProjects()
            flash(t('writeChapterDeleted'))
          } catch (err) {
            flash(t('writeDeleteFailed') + messageOf(err))
          }
        }

        const deleteCharacter = async (row) => {
          if (!project || !row || typeof row.name !== 'string' || row.name === '') return
          const shown = row.title !== '' ? row.title : row.name
          if (!(await confirmDialog(t('writeDeleteCharacterConfirm') + shown + '？\n' + t('writeDeleteCharacterSub'), { danger: true }))) return
          try {
            await vaultApiPost('/write-del-character', {
              path: project.path,
              name: row.name,
            })
            /* 删的正好是当前打开的这一篇 → 清空右栏 */
            if (file && file.path === row.path) {
              setFile(null)
              setActiveFile('')
              setDraft('')
            }
            await loadProject(project.path, { keepOpen: true })
            flash(t('writeCharacterDeleted'))
          } catch (err) {
            flash(t('writeDeleteFailed') + messageOf(err))
          }
        }
        const deleteSettingKind = async (kind) => {
          if (!project || kind === '') return
          if (!(await confirmDialog(t('writeDeleteSettingKindConfirm') + kind + '？\n' + t('writeDeleteSettingKindSub'), { danger: true }))) return
          try {
            await vaultApiPost('/write-del-setting-kind', { path: project.path, kind })
            /*
             * 删掉的分类里正开着条目 → 清空右栏。
             * 分组类看目录前缀（设定\<分类>/...），单文件类就是那一篇（设定\<分类>.md）。
             */
            const openPath = file && typeof file.path === 'string' ? file.path : ''
            const kindDir = project.path + '/设定/' + kind + '/'
            const kindFile = project.path + '/设定/' + kind + '.md'
            if (openPath !== '' && (openPath.indexOf(kindDir) === 0 || openPath === kindFile)) {
              setFile(null)
              setActiveFile('')
              setDraft('')
            }
            await loadProject(project.path, { keepOpen: true })
            flash(t('writeSettingKindDeleted'))
          } catch (err) {
            flash(t('writeDeleteFailed') + messageOf(err))
          }
        }


        // 单项目结构（keepOpen=true 时仅刷项目元数据，绝不清空正在编辑的正文）
        const loadProject = async (path, opts) => {
          if (path === '') return null
          const keepOpen = Boolean(opts && opts.keepOpen)
          try {
            const data = await vaultApiGet('/write-project?path=' + encodeURIComponent(path))
            setProject(data)
            setActiveProject(path)
            saveLastWriteProject(root, path)
            if (!keepOpen) {
              setActiveFile('')
              setFile(null)
              setDraft('')
              setOpenVolumes({ 0: true })
            }
            setError('')
            return data
          } catch (err) {
            if (!keepOpen) setProject(null)
            setError(t('writeLoadFailed') + messageOf(err))
            return null
          }
        }

        const memoProjectAtMount = useRef(typeof BOARD_MEMO.write.activeProject === 'string' ? BOARD_MEMO.write.activeProject : '')
        const memoFileAtMount = useRef(typeof BOARD_MEMO.write.activeFile === 'string' ? BOARD_MEMO.write.activeFile : '')
        const consoleAutoTriedRef = useRef('')
        useEffect(() => {
          setActiveProject('')
          setProject(null)
          setFile(null)
          setActiveFile('')
          setDraft('')
          setQuery('')
          consoleAutoTriedRef.current = ''
          void (async () => {
            const rows = await reloadProjects()
            if (rows.length === 0) return
            const memoProject = typeof memoProjectAtMount.current === 'string' ? memoProjectAtMount.current : ''
            const memoFile = typeof memoFileAtMount.current === 'string' ? memoFileAtMount.current : ''
            const memoHit = memoProject !== '' ? rows.find((item) => item && item.path === memoProject) : null
            if (memoHit) {
              const data = await loadProject(memoHit.path)
              if (data && memoFile !== '') await restoreBody(data, memoFile)
              return
            }
            /* 优先自动恢复上一次选中的项目（刷新/重启后进写作区控制台无需重复手选） */
            const lastSaved = readLastWriteProject(root)
            const savedHit = lastSaved !== '' ? rows.find((item) => item && item.path === lastSaved) : null
            if (savedHit) {
              await loadProject(savedHit.path)
              return
            }
            if (rows.length === 1 || consoleOpenRef.current) {
              await loadProject(rows[0].path)
            }
          })()
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [root])

        /* 切入写作控制台且当前无选中项目时，自动加载上一次的项目（兜底首个项目） */
        useEffect(() => {
          if (!consoleOpen || loading || project || projects.length === 0) return
          const guardKey = root + '|' + projects.length
          if (consoleAutoTriedRef.current === guardKey) return
          consoleAutoTriedRef.current = guardKey
          const lastSaved = readLastWriteProject(root)
          const hit = lastSaved !== '' ? projects.find((item) => item && item.path === lastSaved) : null
          void loadProject((hit || projects[0]).path)
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [consoleOpen, loading, projects, project, root])

        useEffect(
          () => () => {
            if (noticeTimer.current) clearTimeout(noticeTimer.current)
            if (saveTimer.current) clearTimeout(saveTimer.current)
          },
          [],
        )

        /*
         * 打开一章正文。
         *
         * 2026-11-18 修（大王报「我第一章不能编辑」）：
         * 老项目 / 新建项目的模板里，章可能只有一行标题、没有正文文件。
         * 原来这里直接 return，点上去像没反应。现在缺文件就先让 Host 补一个
         * 空文件（顺带把「## 标题 | 文件名」写回 项目.md），然后再照常打开。
         */
        const flushDirtyFile = (nextPath) => {
          if (!file || file.readOnly === true || file.path === nextPath || file.text === draft) return
          void vaultApiPost('/file', { path: file.path, content: draft, expectedMtime: file.mtime }, 'PUT').catch(() => {})
        }
        const openChapter = async (chapter, volumeIndex, chapterIndex) => {
          if (!chapter || !project) return
          let fileName = typeof chapter.file === 'string' ? chapter.file : ''
          if (fileName === '') {
            try {
              const made = await vaultApiPost('/write-attach-chapter', {
                path: project.path,
                volumeIndex,
                chapterIndex,
              })
              fileName = made && typeof made.file === 'string' ? made.file : ''
            } catch (err) {
              setError(t('writeAttachFailed') + messageOf(err))
              return
            }
            if (fileName === '') {
              setError(t('writeAttachFailed'))
              return
            }
          }
          const path = project.path + '/正文/' + fileName
          flushDirtyFile(path)
          const chapterTitle = chapter.title !== '' ? chapter.title : fileName
          try {
            const data = await vaultApiGet('/file?path=' + encodeURIComponent(path))
            const text = typeof data.text === 'string' ? data.text : ''
            setFile({
              path,
              name: fileName,
              title: chapterTitle,
              text,
              mtime: data.mtime,
              readOnly: data.readOnly === true,
            })
            setActiveFile(fileName)
            setDraft(text)
            setSaveState('idle')
            setError('')
          } catch (err) {
            setError(t('writeLoadFailed') + messageOf(err))
          }
        }

        /*
         * 按正文文件名找回章节并打开（切到工作台外再切回来用）。
         *
         * 内存里只记 activeFile（文件名），因为下标会随卷章增删漂移；
         * 这里拿文件名在刚拉回来的项目结构里定位 (卷下标, 章下标)，找到才开。
         */
        const restoreBody = async (data, fileName) => {
          const volumes = data && Array.isArray(data.volumes) ? data.volumes : []
          for (let vi = 0; vi < volumes.length; vi += 1) {
            const chapters = volumes[vi] && Array.isArray(volumes[vi].chapters) ? volumes[vi].chapters : []
            for (let ci = 0; ci < chapters.length; ci += 1) {
              const chapter = chapters[ci]
              if (chapter && chapter.file === fileName) {
                // openChapter 读的是 project state，而 loadProject 刚 setProject 还没生效，
                // 所以这里临时借 data.path 拼正文路径，不依赖 state。
                const path = data.path + '/正文/' + fileName
                try {
                  const fileData = await vaultApiGet('/file?path=' + encodeURIComponent(path))
                  const text = typeof fileData.text === 'string' ? fileData.text : ''
                  setFile({
                    path,
                    name: fileName,
                    title: chapter.title !== '' ? chapter.title : fileName,
                    text,
                    mtime: fileData.mtime,
                    readOnly: fileData.readOnly === true,
                  })
                  setActiveFile(fileName)
                  setDraft(text)
                  setSaveState('idle')
                  setError('')
                } catch (err) {
                  setError(t('writeLoadFailed') + messageOf(err))
                }
                return true
              }
            }
          }
          return false
        }

        /*
         * 打开设定（2026-11-24 起设定是平铺单文件：设定\<分类>.md）。
         * 左栏一行就是一篇，点一下直接开。
         */
        const openSetting = async (row) => {
          if (!row || typeof row.path !== 'string' || row.path === '') return
          flushDirtyFile(row.path)
          try {
            const data = await vaultApiGet('/file?path=' + encodeURIComponent(row.path))
            const text = typeof data.text === 'string' ? data.text : ''
            setFile({
              path: row.path,
              name: row.name,
              title: typeof row.kind === 'string' && row.kind !== '' ? row.kind : row.name,
              text,
              mtime: data.mtime,
              readOnly: data.readOnly === true,
            })
            setActiveFile('')
            setDraft(text)
            setSaveState('idle')
            setError('')
          } catch (err) {
            setError(t('writeLoadFailed') + messageOf(err))
          }
        }

        /*
         * 打开人物（2026-11-24）：人物是独立板块，一人一篇 人物\<人名>.md。
         */
        const openCharacter = async (row) => {
          if (!row || typeof row.path !== 'string' || row.path === '') return
          flushDirtyFile(row.path)
          try {
            const data = await vaultApiGet('/file?path=' + encodeURIComponent(row.path))
            const text = typeof data.text === 'string' ? data.text : ''
            setFile({
              path: row.path,
              name: row.name,
              title: row.title !== '' ? row.title : row.name,
              text,
              mtime: data.mtime,
              readOnly: data.readOnly === true,
            })
            setActiveFile('')
            setDraft(text)
            setSaveState('idle')
            setError('')
          } catch (err) {
            setError(t('writeLoadFailed') + messageOf(err))
          }
        }
        /*
         * 标题原地改名（2026-11-19 大王要求）：
         * 编辑模式下点标题变输入框；阅读模式纯文本、无悬停提示。
         * 章节改的是 项目.md 里的标题（走 /write-rename-chapter，正文文件名不动）；
         * 设定文件没有「结构标题」，改的是文件名（走 /rename）。
         */
        const [titleEdit, setTitleEdit] = useState(null)
        const titleGuard = useRef(false)
        const findChapterOf = (proj, fileName) => {
          const volumes = proj && Array.isArray(proj.volumes) ? proj.volumes : []
          for (let vi = 0; vi < volumes.length; vi += 1) {
            const chapters = volumes[vi] && Array.isArray(volumes[vi].chapters) ? volumes[vi].chapters : []
            for (let ci = 0; ci < chapters.length; ci += 1) {
              if (chapters[ci] && chapters[ci].file === fileName) return { vi, ci }
            }
          }
          return null
        }
        const startTitleEdit = () => {
          if (!file || file.readOnly === true) return
          titleGuard.current = false
          setTitleEdit({ value: file.title !== '' ? file.title : file.name })
        }
        const closeTitleEdit = () => {
          titleGuard.current = true
          setTitleEdit(null)
        }
        const commitTitleEdit = async () => {
          if (!titleEdit || !file) return
          if (titleGuard.current) return
          titleGuard.current = true
          const typed = String(titleEdit.value).trim()
          const oldTitle = file.title !== '' ? file.title : file.name
          if (typed === '' || typed === oldTitle) {
            setTitleEdit(null)
            return
          }
          try {
            if (file.text !== draft) await save(true)
            const spot = project ? findChapterOf(project, file.name) : null
            if (spot && project) {
              const renamed = await vaultApiPost('/write-rename-chapter', {
                path: project.path,
                volumeIndex: spot.vi,
                chapterIndex: spot.ci,
                name: typed,
              })
              const nextFileName = renamed && typeof renamed.file === 'string' && renamed.file !== '' ? renamed.file : file.name
              setTitleEdit(null)
              const data = await loadProject(project.path, { keepOpen: true })
              if (data) await restoreBody(data, nextFileName)
              flash(t('writeChapterRenamed'))
            } else {
              const finalName = /\.md$/i.test(file.name) && !/\.md$/i.test(typed) ? typed + '.md' : typed
              const res = await vaultApiPost('/rename', { path: file.path, name: finalName })
              const nextPath = res && typeof res.path === 'string' && res.path !== '' ? res.path : file.path
              setTitleEdit(null)
              setFile({ ...file, path: nextPath, name: nextPath.slice(nextPath.lastIndexOf('/') + 1), title: typed.replace(/\.md$/i, '') })
              setActiveFile('')
              if (activeProject !== '') void loadProject(activeProject, { keepOpen: true })
              flash(t('vaultRenamed'))
            }
          } catch (err) {
            titleGuard.current = false
            setError(t('writeSaveFailed') + messageOf(err))
          }
        }

        /* 历史版本恢复后重读正文（2026-11-19）：只换内容与 mtime，不动模式与选中。 */
        const reloadDoc = async (path) => {
          try {
            const data = await vaultApiGet('/file?path=' + encodeURIComponent(path))
            const text = typeof data.text === 'string' ? data.text : ''
            setFile({ ...file, path, text, mtime: data.mtime, readOnly: data.readOnly === true })
            setDraft(text)
            setSaveState('idle')
            flash(t('vaultSnapshotRestored'))
          } catch (err) {
            setError(t('writeLoadFailed') + messageOf(err))
          }
        }

        const save = async (silent) => {
          if (!file) return
          setSaveState('saving')
          try {
            const saved = await vaultApiPost('/file', { path: file.path, content: draft, expectedMtime: file.mtime }, 'PUT')
            setFile({ ...file, text: draft, mtime: saved.mtime })
            setSaveState('saved')
            if (!silent) flash(t('writeSaved'))
            // 字数变了，局部刷新项目结构（绝不清空正在编辑的正文）
            if (activeProject !== '') void loadProject(activeProject, { keepOpen: true })
          } catch (err) {
            setSaveState('error')
            setError(t('writeSaveFailed') + messageOf(err))
          }
        }

        /* 复制全文（ReaderBar 用） */
        const copyAll = async () => {
          if (!file) return
          const ok = await writeClipboard(draft !== '' ? draft : (file.text || ''))
          if (ok) flash(t('copied'))
        }

        /* 打开查找（ReaderBar 用）：用浏览器原生查找面板 */
        const openFind = () => {
          if (typeof window !== 'undefined' && typeof window.find === 'function') {
            window.find('', false, false, true, false, false, false)
          }
        }


        useEffect(() => {
          if (!file || file.text === draft) return undefined
          if (saveTimer.current) clearTimeout(saveTimer.current)
          saveTimer.current = setTimeout(() => {
            saveTimer.current = null
            void save(true)
          }, 1200)
          return () => {
            if (saveTimer.current) clearTimeout(saveTimer.current)
          }
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [draft, file])

        /* 离开时立即落盘（同素材区） */
        useFlushOnLeave(() => {
          if (!file || file.text === draft) return
          void save(true)
        })

        const textToEditor = (node, text) => {
          if (!node) return
          mdPaintEditor(node, String(text).replaceAll('\u00a0', ' '), -1, null, docImageSrc)
        }
        const readSelection = () => readSelectionIn(editorRef.current)
        const setCaret = (node, offset) => setCaretIn(node, offset, draft)
        
        /* 编辑态实时预览（2026-11-19 大王要求）：非当前行隐藏 md 符号但保留效果，
           当前行显示符号；删掉符号效果同步消失。三处编辑器共用同一个 hook。 */
        const mdPreview = useMdPreview({
          editorRef,
          draft,
          setDraft,
          editorToText,
          uploadImage: uploadPastedImage,
          onInsertImage: (sel) => {
            void pickImageFromVault((rel, name) => {
              const alt = String(name || 'image').replace(/\.[^.]+$/, '')
              const snippet = '![' + alt + '](' + rel + ')'
              setDraft((prev) => insertImageSnippet(prev, snippet, sel))
              setImageTick((tick) => tick + 1)
            }, (err) => setError(t('imagePasteFailed') + messageOf(err)))
          },
          imageSrc: docImageSrc,
          readOnly: file !== null && file.readOnly === true,
          t,
          onError: (err) => { setError(t('imagePasteFailed') + messageOf(err)); setImageTick((tick) => tick + 1) },
        })

        /** 格式按钮：插 markdown 标记，绝不生成 HTML。 */
        const applyFormat = (kind) => {
          if (!file) return
          const picked = readSelection() || { start: 0, end: 0 }
          const start = picked.start
          const end = picked.end
          const value = draft
          const lineStart = value.lastIndexOf('\n', start - 1) + 1
          const lineHead = value.slice(lineStart)
          let next = value
          let caret = start
          if (kind === 'body') {
            // 正文：去掉行首的 ## / > / - （回到普通段落）
            if (/^##\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(3)
              caret = Math.max(lineStart, start - 3)
            } else if (/^>\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(2)
              caret = Math.max(lineStart, start - 2)
            } else if (/^-\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(2)
              caret = Math.max(lineStart, start - 2)
            } else {
              next = value
            }
          } else if (kind === 'h2') {
            if (/^##\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(3)
              caret = Math.max(lineStart, start - 3)
            } else {
              next = value.slice(0, lineStart) + '## ' + lineHead
              caret = start + 3
            }
          } else if (kind === 'quote') {
            if (/^>\s/.test(lineHead)) {
              next = value.slice(0, lineStart) + lineHead.slice(2)
              caret = Math.max(lineStart, start - 2)
            } else {
              next = value.slice(0, lineStart) + '> ' + lineHead
              caret = start + 2
            }
          }
          if (next === value) return
          setDraft(next)
          requestAnimationFrame(() => {
            if (!editorRef.current) return
            textToEditor(editorRef.current, next)
            editorRef.current.focus()
            setCaret(editorRef.current, caret)
          })
        }

        /**
         * 续写 / 对白润色 / 大纲表。
         *
         * 三者行为不同，不能一把梭：
         *   续写   —— 结果**追加**到正文末尾（接着写，不是替换掉已有的）
         *   润色   —— 结果**替换**选中段（没选中就整篇）
         *   大纲表 —— 只看结构、给意见，**不碰正文**（结果留在会话里）
         *
         * 前两个走 askOnce 取回正文再改文档；第三个只发不等结果。
         */
        const sendToAssist = async (how) => {
          if (root === '') {
            flash(t('assistNeedWorkspace'))
            return
          }
          const picked = readSelection()
          const hasSelection = picked && picked.end > picked.start
          const body = file ? (hasSelection ? draft.slice(picked.start, picked.end) : draft) : ''
          let head = ''
          let payload = body
          if (how === 'continue') {
            head = t('writePromptContinue')
            /* 续写要带上已写的部分当上下文，否则模型不知道接着写什么 */
            payload = file ? draft : body
          } else if (how === 'dialog') {
            head = t('writePromptDialog')
          } else {
            head = t('writePromptOutline')
            payload = project
              ? (project.volumes || []).map((vol) =>
                  '【' + (vol.title || t('writeUntitledVolume')) + '】\n' +
                  (vol.chapters || []).map((ch, ci) =>
                    '  ' + ('0' + (ci + 1)).slice(-2) + ' ' + (ch.title || t('writeUntitledChapter')) +
                    (ch.file ? '（' + (ch.words || 0) + ' 字）' : '（未写）')).join('\n'),
                ).join('\n\n')
              : ''
          }
          if (payload.trim() === '' && how !== 'outline') {
            flash(t('writeNoBody'))
            return
          }
          const message = head + (payload.trim() === '' ? '' : '\n\n' + payload)

          /* ③ 大纲表：只看结构，不取回、不改正文 */
          if (how === 'outline') {
            try {
              const api = assistantApi(props.ctx)
              const id = await api.sendText(root, '', message)
              await api.saveBinding(root, id)
              flash(t('writeSentToAssist'))
            } catch (err) {
              const raw = messageOf(err)
              setError(raw === 'no-workspace' ? t('assistNeedWorkspace') : t('writeLoadFailed') + raw)
            }
            return
          }

          if (!file) {
            flash(t('writeNoBody'))
            return
          }
          /* 整篇且很长时先通过统一确认弹层二次确认 */
          if (!hasSelection && how === 'dialog' && body.length > 3000) {
            const ok = await confirmDialog(t('writeConfirmWhole').replace('{n}', String(body.length)))
            if (!ok) return
          }
          setAiBusy(true)
          try {
            const api = assistantApi(props.ctx)
            const got = await api.askOnce(root, '', message)
            await api.saveBinding(root, got.id)
            if (got.empty || got.text.trim() === '') {
              flash(t('writeAiEmpty'))
              return
            }
            /* 续写：追加到末尾，中间补一个空行 */
            if (how === 'continue') {
              const sep = draft.trimEnd() === '' ? '' : '\n\n'
              const next = draft.trimEnd() + sep + got.text
              setDraft(next)
              requestAnimationFrame(() => {
                if (!editorRef.current) return
                textToEditor(editorRef.current, next)
                setCaret(editorRef.current, next.length)
              })
              flash(t('writeAiDone'))
              return
            }
            /* 润色：替换选中段（没选中就整篇） */
            const start = hasSelection ? picked.start : 0
            const end = hasSelection ? picked.end : draft.length
            const next = draft.slice(0, start) + got.text + draft.slice(end)
            setDraft(next)
            requestAnimationFrame(() => {
              if (!editorRef.current) return
              textToEditor(editorRef.current, next)
              setCaret(editorRef.current, start + got.text.length)
            })
            flash(t('writeAiDone'))
          } catch (err) {
            const raw = messageOf(err)
            if (raw === 'ai-timeout') {
              flash(t('writeAiTimeout'))
            } else {
              setError(raw === 'no-workspace' ? t('assistNeedWorkspace') : t('writeAiFailed') + raw)
            }
          } finally {
            setAiBusy(false)
          }
        }

        /**
         * 新建项目。
         *
         * ⚠️ 这里**不能**用 window.prompt —— DSH 是 Electron，渲染进程没有 prompt，
         * 调用会直接返回 null 且不弹窗，表现就是「点了没反应」（2026-11-17 实际踩到）。
         * 所以改成自绘输入条：先点按钮把 newProjectOpen 打开，用户填名字回车再提交。
         * 素材库的「新建文件/文件夹」2026-11-24 起改成「预填默认名 + 确定 / 取消」的原地输入行：
 * 点 ＋ 只摆一行输入框，点确定（或回车）才真的落盘，取消 / Esc / 留空都不写盘。
 * （2026-11-19 那版是「建完再进改名态」，等于先落盘一个错名字，已被大王否掉。）
         */
        const openNewProject = () => {
          if (root === '') {
            flash(t('assistNeedWorkspace'))
            return
          }
          setProjectDraft(t('writeNewProjectDefault'))
          setNewProjectOpen(true)
        }

        const commitNewProject = async () => {
          if (!newProjectOpen) return
          const name = String(projectDraft).trim() || t('writeNewProjectDefault')
          setNewProjectOpen(false)
          try {
            const made = await vaultApiPost('/write-new', { name })
            await reloadProjects()
            await loadProject(made.path)
            flash(t('writeProjectCreated'))
          } catch (err) {
            setError(t('writeSaveFailed') + messageOf(err))
          }
        }

        /*
         * ── 结构编辑动作（2026-11-18 大王需求）─────────────────────
         *
         * 只剩三种「改名」了（新建走 createItem 那套确认制，不经过 commitEdit）：
         *   rename-project / rename-volume / rename-chapter
         * 都只做一件事：把「要改什么」放进 editPrompt，让左栏画出输入条。
         * 真正落盘在 commitEdit —— 一处写盘，三处复用。
         */
        const openEdit = (kind, payload, value) => {
          editGuard.current = false
          setEditTip('')
          setEditPrompt({ kind, ...payload })
          setEditDraft(value === undefined || value === null ? '' : String(value))
        }

        const closeEdit = () => {
          setEditPrompt(null)
          setEditDraft('')
          setEditTip('')
        }

        /* 输入框的占位提示：改名时空着不合适，直接用默认名当提示 */
        /*
         * 改名防重入（2026-11-19）：原地输入框的 Enter 与 blur 会同时打进来，
         * 两个回调拿的是同一份旧 state，没有闸门会 POST 两次（第二次必然重名失败）。
         */
        const editGuard = useRef(false)

        const editPlaceholderOf = () => {
          if (!editPrompt) return ''
          if (editPrompt.kind === 'rename-project') return t('writeProjectNamePrompt')
          if (editPrompt.kind === 'rename-volume') return t('writeVolumeNamePrompt')
          if (editPrompt.kind === 'rename-chapter') return t('writeChapterNamePrompt')
          if (editPrompt.kind === 'rename-setting-kind') return t('writeRenameSettingKindPrompt')
          if (editPrompt.kind === 'rename-character') return t('writeCharacterNamePrompt')
          return ''
        }

        const editLabelOf = () => {
          if (!editPrompt) return ''
          if (editPrompt.kind === 'rename-project') return t('writeRenameProject')
          if (editPrompt.kind === 'rename-volume') return t('writeRenameVolume')
          if (editPrompt.kind === 'rename-chapter') return t('writeRenameChapter')
          if (editPrompt.kind === 'rename-setting-kind') return t('writeRenameSettingKind')
          if (editPrompt.kind === 'rename-character') return t('writeRenameCharacter')
          return ''
        }

        /*
         * 提交。改名类必须有值；新建类允许空（走默认名）。
         * 成功后一律重新 loadProject —— 卷章结构可能整体重排（补写 项目.md 时），
         * 局部 patch 状态容易和磁盘不一致。
         */
        const commitEdit = async () => {
          if (!editPrompt) return
          const kind = editPrompt.kind
          /*
           * 只有「改项目名」能脱离当前打开的项目干活 —— 它认的是右键点中的那本。
           * 其余四种卷/章操作都要有已打开的项目才有落点；
           * 这里显式判一次并关掉输入条，别留一个点了没反应的输入条在界面上。
           */
          if (kind !== 'rename-project' && !project) {
            closeEdit()
            return
          }
          if (editGuard.current) return
          editGuard.current = true
          /*
           * 改名项目的目标路径以「右键点中的那本书」为准，不用当前打开的那本 ——
           * 用户可以在没切过去的情况下直接改别的项目名。
           */
          const targetPath = kind === 'rename-project'
            ? String(editPrompt.path || (project ? project.path : ''))
            : project.path
          const typed = String(editDraft).trim()
          if (kind.indexOf('rename-') === 0 && typed === '') {
            setEditTip(t('writeNameRequired'))
            /* 2026-11-24 修：早退时 editGuard 已经是 true，这里要放回去。
               否则之后的 Enter / blur 全被 `if (editGuard.current) return` 吃掉，
               输入条再也关不掉（大王报的「重命名一直停在输入框」）。 */
            editGuard.current = false
            return
          }
          try {
            if (kind === 'rename-project') {
              await vaultApiPost('/write-rename-project', { path: targetPath, name: typed })
              if (project && project.path === targetPath) await loadProject(targetPath, { keepOpen: true })
              await reloadProjects()
              flash(t('writeProjectRenamed'))
            } else if (kind === 'rename-volume') {
              const res = await vaultApiPost('/write-rename-volume', {
                path: project.path,
                index: editPrompt.index,
                name: typed,
              })
              if (res && res.renamedFrom && res.dir && file && activeFile.startsWith(res.renamedFrom + '/')) {
                const nextRel = res.dir + activeFile.slice(res.renamedFrom.length)
                setActiveFile(nextRel)
                setFile((cur) => (cur ? { ...cur, name: nextRel, path: project.path + '/正文/' + nextRel } : cur))
              }
              await loadProject(project.path, { keepOpen: true })
              flash(t('writeVolumeRenamed'))
            } else if (kind === 'rename-chapter') {
              const res = await vaultApiPost('/write-rename-chapter', {
                path: project.path,
                volumeIndex: editPrompt.volumeIndex,
                chapterIndex: editPrompt.chapterIndex,
                name: typed,
              })
              if (res && res.file && res.renamedFrom && file && activeFile.endsWith('/' + res.renamedFrom)) {
                setActiveFile(res.file)
                setFile((cur) => (cur ? { ...cur, name: res.file, title: res.title || typed, path: project.path + '/正文/' + res.file } : cur))
              }
              await loadProject(project.path, { keepOpen: true })
              flash(t('writeChapterRenamed'))
            } else if (kind === 'rename-setting-kind') {
              const res = await vaultApiPost('/write-rename-setting-kind', {
                path: project.path,
                from: editPrompt.settingKind,
                to: typed,
              })
              if (file && file.path === project.path + '/设定/' + editPrompt.settingKind + '.md') {
                const nextKind = (res && res.kind) || typed
                setFile((cur) => (cur ? { ...cur, name: nextKind + '.md', title: nextKind, path: project.path + '/设定/' + nextKind + '.md' } : cur))
              }
              await loadProject(project.path, { keepOpen: true })
              flash(t('writeSettingKindRenamed'))
            } else if (kind === 'rename-character') {
              const res = await vaultApiPost('/write-rename-character', {
                path: project.path,
                from: editPrompt.characterName,
                to: typed,
              })
              if (file && file.path === project.path + '/人物/' + editPrompt.characterName) {
                const nextTitle = (res && res.title) || typed
                setFile((cur) => (cur ? { ...cur, name: nextTitle + '.md', title: nextTitle, path: project.path + '/人物/' + nextTitle + '.md' } : cur))
              }
              await loadProject(project.path, { keepOpen: true })
              flash(t('writeCharacterRenamed'))
            }
            closeEdit()
          } catch (err) {
            editGuard.current = false
            /* 2026-11-24 修：Host 拒绝（同名分类已存在 / 分类不存在 / 分类是单独文件）时
             原来只把错误写进 tip、输入条留在原地，用户只能刷新页面。
             错误要靠 flash 报出来（tip 在输入条里，条一收就看不见了）。 */
            flash(t('writeSaveFailed') + messageOf(err))
            closeEdit()
          }
        }

        // 搜索过滤：项目名
        const q = query.trim().toLowerCase()
        const filteredProjects = q === ''
          ? projects
          : projects.filter((item) => item.name.toLowerCase().includes(q))

        const dirty = !!file && file.text !== draft

        /*
         * 目录（2026-11-25 大王改定）：右栏上半区**不是**项目的卷章列表，
         * 而是「当前这篇正文里有哪些 # 标题」——和文案区、素材区用同一套
         * buildDocOutline。理由：目录是给长文本 / 电子书那种文档用的，
         * 正文里写了标题格式才该出现在目录里；卷章结构在左栏已经看得见。
         */
        const outlineItems = buildDocOutline(null, file, mode).map((node) => ({
          id: node.id,
          label: node.title,
          level: node.level,
          meta: '',
          line: node.line,
        }))

        return h(
          'div',
          { className: 'wb-pane wbg-root', hidden: props.hidden === true },
          h(WritingList, {
            t,
            projects: filteredProjects,
            project,
            query,
            exists,
            loading,
            activeFile,
            /* 设定区的选中态（2026-11-24 改版补上）：点开哪一篇，左栏要把那一行点亮。
           这里给的是当前打开文件的库内路径（含 设定/<分类>/ 前缀），左栏拿它跟每条 entry.path 比。 */
            activeSettingPath: file ? file.path : '',
            openVolumes,
            searching: writeSearching,
            searchResults: writeSearchResults,
            searchError: writeSearchError,
            onQuery: (val) => {
              setQuery(val)
              if (writeSearchTimer.current !== null) { clearTimeout(writeSearchTimer.current); writeSearchTimer.current = null }
              const kw = String(val || '').trim()
              if (kw === '' || !project || !project.path) {
                ++writeSearchSeq.current
                setWriteSearching(false)
                setWriteSearchError('')
                setWriteSearchResults([])
                return
              }
              writeSearchTimer.current = setTimeout(async () => {
                writeSearchTimer.current = null
                const seq = ++writeSearchSeq.current
                setWriteSearching(true)
                setWriteSearchError('')
                try {
                  const data = await vaultApiGet('/search?scope=' + encodeURIComponent(project.path) + '&q=' + encodeURIComponent(kw))
                  if (seq !== writeSearchSeq.current) return
                  setWriteSearchResults(Array.isArray(data && data.items) ? data.items : [])
                } catch (err) {
                  if (seq !== writeSearchSeq.current) return
                  setWriteSearchError(messageOf(err))
                }
              }, 200)
            },
            onPickSearch: (item) => {
              setQuery('')
              setWriteSearching(false)
              setWriteSearchResults([])
              setConsoleOpen(false)
              if (!project || !item || typeof item.path !== 'string') return
              const targetPath = item.path
              const vols = Array.isArray(project.volumes) ? project.volumes : []
              for (let vi = 0; vi < vols.length; vi += 1) {
                const chs = Array.isArray(vols[vi].chapters) ? vols[vi].chapters : []
                for (let ci = 0; ci < chs.length; ci += 1) {
                  const ch = chs[ci]
                  const chPath = ch && ch.file ? (project.path + '/正文/' + ch.file) : ''
                  if (ch && (ch.path === targetPath || chPath === targetPath || targetPath.endsWith('/' + ch.file))) {
                    setOpenVolumes((prev) => ({ ...prev, [vi]: true }))
                    void openChapter(ch, vi, ci)
                    return
                  }
                }
              }
              const chars = Array.isArray(project.characters) ? project.characters : []
              const hitChar = chars.find((c) => c && (c.path === targetPath || targetPath.endsWith('/' + c.name + '.md') || targetPath.endsWith('/' + c.name)))
              if (hitChar) { void openCharacter(hitChar); return }
              const sets = Array.isArray(project.settings) ? project.settings : []
              const hitSet = sets.find((s) => s && (s.path === targetPath || targetPath.endsWith('/' + s.kind + '.md')))
              if (hitSet) { void openSetting(hitSet); return }
              void openSetting({ kind: item.name.replace(/\.md$/i, ''), path: targetPath })
            },
            onProject: (path) => void loadProject(path),
            consoleOpen,
            onOpenConsole: () => setConsoleOpen((v) => !v),
            onSetAllVolumes: (nextOpen) => {
              const map = {}
              const vols = project && Array.isArray(project.volumes) ? project.volumes : []
              for (let i = 0; i < vols.length; i += 1) map[i] = nextOpen
              setOpenVolumes(map)
            },
            onOpenChapter: (ch, vi, ci) => { setConsoleOpen(false); void openChapter(ch, vi, ci) },
            /*
             * 设定（2026-11-24 重做）：平铺单文件，一行一篇，点开就写。
             * 新建分类 / 新建人物也是「先摆输入行、确认才落盘」—— 与卷章保持一致手感。
             */
            onOpenSetting: (row) => { setConsoleOpen(false); void openSetting(row) },
            onAddSettingKind: () => openCreateSetting(),
            onRenameSettingKind: (kind) => openEdit('rename-setting-kind', { settingKind: kind }, kind),
            onDeleteSettingKind: (kind) => void deleteSettingKind(kind),
            /* 人物板块（2026-11-24 新增）：一人一篇，点开就写，右键改名/删除 */
            onOpenCharacter: (row) => { setConsoleOpen(false); void openCharacter(row) },
            onAddCharacter: () => openCreateCharacter(),
            onRenameCharacter: (row) => openEdit(
              'rename-character',
              { characterName: row.name },
              row.title !== '' ? row.title : row.name,
            ),
            onDeleteCharacter: (row) => void deleteCharacter(row),
            onToggleVolume: (vi) => setOpenVolumes((next) => ({ ...next, [vi]: next[vi] !== true })),
            onCreate: () => openNewProject(),
            /* 右键删除项目（2026-11-18） */
            onDeleteProject: (item) => void deleteProject(item),
            /* 复制绝对路径（2026-11-22 大王要求）：入口在左栏右键菜单，文件夹与文件都能复制 */
            onCopyPath: (relPath) => void copyRelPath(relPath),
            onCopyFile: (relPath) => void copyRelFile(relPath),
            /* 结构编辑（2026-11-18）：项目改名 / 加卷 / 改卷名 / 加章 / 改章名 */
            onRenameProject: (item) => openEdit('rename-project', { path: item.path, item }, item.name),
            onAddVolume: () => openCreateVolume(),
            onRenameVolume: (index, title) => openEdit('rename-volume', { index }, title),
            onAddChapter: (volumeIndex) => openCreateChapter(volumeIndex),
            onRenameChapter: (volumeIndex, chapterIndex, title) =>
              openEdit('rename-chapter', { volumeIndex, chapterIndex }, title),
            /* 删卷 / 删章（2026-11-18）：入口只在右键菜单里 */
            onDeleteVolume: (index, title) => void deleteVolume(index, title),
            onDeleteChapter: (volumeIndex, chapterIndex, title) =>
              void deleteChapter(volumeIndex, chapterIndex, title),
            /*
             * 原地改名（2026-11-19 大王要求）：把「正在改哪一个」和输入框状态交给左栏，
             * 左栏负责把那一行标题本身的字换成输入框，不再弹底部输入条。
             *
             * kind / vi / ci / path 是判定用的定位坐标：
             *   项目 → path 比；卷 → vi 比；章 → vi + ci 比。
             */
            editProj: editPrompt
              ? {
                kind: editPrompt.kind,
                vi: editPrompt.index !== undefined ? editPrompt.index : editPrompt.volumeIndex,
                ci: editPrompt.chapterIndex,
                path: editPrompt.path,
                settingKind: editPrompt.settingKind,
                /* 人物原地改名要用：左栏拿它和 row.name 比，决定哪一行换成输入框 */
                characterName: editPrompt.characterName,
                label: editLabelOf(),
                placeholder: editPlaceholderOf(),
                draft: editDraft,
                tip: editTip,
                onDraft: setEditDraft,
                commit: () => void commitEdit(),
                cancel: closeEdit,
              }
              : null,
            /* 新建项目输入条（2026-11-18）：状态仍在 Board 里，传下去让左栏贴着标题行画 */
            /*
             * 新建输入行（2026-11-24）：状态在 Board，左栏只负责画。
             * 与 newProj 一样走文档流、贴着点 ＋ 的地方。
             */
            createItem: createItem
              ? {
                kind: createItem.kind,
                vi: createItem.vi,
                value: createItem.value,
                placeholder: createItem.placeholder || '',
                tip: createItem.tip || '',
                onValue: (next) => setCreateItem({ ...createItem, value: next }),
                commit: () => void commitCreateItem(),
                cancel: closeCreate,
              }
              : null,
            newProj: newProjectOpen
              ? {
                draft: projectDraft,
                onDraft: setProjectDraft,
                commit: () => void commitNewProject(),
                cancel: () => setNewProjectOpen(false),
              }
              : null,
            panelHidden: headHidden,
            onTogglePanel: () => setHeadHidden((hidden) => !hidden),
            style: consoleOpen ? { display: 'none' } : { width: (headHidden ? 30 : listW) + 'px' },
          }),
          /* 列表 | 正文 分隔线（2026-11-18 可拖宽；左栏收起或打开控制台时不渲染） */
          (consoleOpen || headHidden) ? null : h(Splitter, {
            className: 'wbg-split',
            width: listW,
            applyWidth: setListW,
            min: 160,
            max: 460,
            dir: 'right',
          }),
          consoleOpen
            ? (!project
              ? h('div', { className: 'wbg-console' },
                h('div', { className: 'wbg-console-empty' },
                  h('div', null, loading ? '正在加载上一次的项目…' : '当前还没有选中的写作项目。'),
                  projects.length > 0
                    ? h('div', { style: { marginTop: '12px', display: 'inline-flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' } },
                      projects.map((item) => h('button', {
                        key: item.path,
                        type: 'button',
                        className: 'dn-btn dn-btn-primary',
                        onClick: () => void loadProject(item.path),
                      }, '打开《' + item.name + '》')),
                    )
                    : h('button', { type: 'button', className: 'dn-btn', style: { marginTop: '12px' }, onClick: () => setConsoleOpen(false) }, '切回正文新建项目'),
                ),
              )
              : (() => {
                const pName = project.title || project.name
                const pDir = project.path
                const settingsList = Array.isArray(project.settings) ? project.settings : []
                const charsList = Array.isArray(project.characters) ? project.characters : []
                const volsList = Array.isArray(project.volumes) ? project.volumes : []
                const totalChapters = volsList.reduce((acc, v) => acc + (Array.isArray(v.chapters) ? v.chapters.length : 0), 0)
                const wordsOfSetting = (pred) => settingsList.reduce((best, s) => (s && pred(s) ? Math.max(best, Number(s.words) || 0) : best), 0)
                /* 前三项硬性验收标准（跳过新建项目自带的十来字空模板；Step 0 不算验收门槛） */
                const hasInspiration = wordsOfSetting((s) => typeof s.name === 'string' && s.name.startsWith('00-灵感')) >= 20
                const hasConcept = wordsOfSetting((s) => typeof s.name === 'string' && s.name.startsWith('00-立意')) >= 30
                const hasOutline = wordsOfSetting((s) => typeof s.name === 'string' && s.name.startsWith('01-总纲')) >= 30 || wordsOfSetting((s) => s.kind === '大纲') >= 60
                const hasWorldSetting = wordsOfSetting((s) => typeof s.name === 'string' && (s.name.includes('世界') || s.name.includes('设定'))) >= 30
                  || wordsOfSetting((s) => s.kind === '地图') >= 50
                  || settingsList.some((s) => s && !s.fixed && typeof s.name === 'string' && !/^0[0-3]-/.test(s.name) && (Number(s.words) || 0) >= 30)
                const readyChars = charsList.filter((c) => c && (Number(c.words) || 0) >= 30).length
                const hasChars = readyChars >= 2
                const hasVolumeOutline = wordsOfSetting((s) => typeof s.name === 'string' && s.name.startsWith('02-卷纲')) >= 50
                const hasPlotline = wordsOfSetting((s) => s.kind === '情节线') >= 50 || wordsOfSetting((s) => typeof s.name === 'string' && s.name.startsWith('02-情节线')) >= 50
                const step1Ok = hasConcept
                const step2Ok = step1Ok && hasOutline && hasWorldSetting && hasChars
                const step3Ok = step2Ok && hasVolumeOutline && hasPlotline
                const step2Missing = [
                  !hasOutline ? '总纲/大纲' : '',
                  !hasWorldSetting ? '核心设定' : '',
                  !hasChars ? '主角+必要配角(' + readyChars + '/2)' : '',
                ].filter(Boolean)
                const step3Missing = [
                  !hasVolumeOutline ? '单卷卷纲' : '',
                  !hasPlotline ? '情节线' : '',
                ].filter(Boolean)
                return h(BoardConsole, {
                  boardKey: 'write',
                  boardTitle: '创作控制台',
                  flowTitle: '五步创作流程',
                  backLabel: '切回正文',
                  showProjects: true,
                  projects,
                  activeProject,
                  projectLabel: pName,
                  onSelectProject: (p) => void loadProject(p),
                  assistantStatus,
                  subagentData,
                  onRefreshSubagents: () => void refreshSubagents(),
                  onDispatch: dispatchToAssistant,
                  onBackToEditor: () => setConsoleOpen(false),
                  flash,
                  steps: [
                    {
                      key: 'step0', num: '0', title: '说出你的灵感（开书前期启发）', target: '设定/00-灵感碎片.md（可选）',
                      badge: hasInspiration ? '已有灵感' : '可选起点', badgeKind: 'opt', locked: false,
                      actions: [{ label: '说出你的灵感', prompt: '请加载 write-inspiration 技能，针对当前项目《' + pName + '》（目录：' + pDir + '）开启开书前期灵感启发对话。请先向我抛出开场白，邀请我丢出一句话、一个画面、一个人物或任何想法，不要一次性甩问卷，也不要现在派发子智能体。' }],
                    },
                    {
                      key: 'step1', num: '1', title: '立意与定位', target: '设定/00-立意与定位.md',
                      badge: step1Ok ? '已验收' : '待验收', badgeKind: step1Ok ? 'done' : 'todo', locked: false,
                      checks: [
                        { label: '设定/00-立意与定位.md (≥30字)', ok: hasConcept },
                      ],
                      actions: [{ label: '派设定官起草立意', prompt: '请加载 write-pipeline 技能，针对当前项目《' + pName + '》（目录：' + pDir + '）执行【第1步：立意与定位】。请在当前会话内通过 subagent 派发命名为 agent-outline 的子智能体起草立意与定位（落盘目标：设定/00-立意与定位.md），等它回报后由你汇总给我确认，确认前不要写盘。' }],
                    },
                    {
                      key: 'step2', num: '2', title: '核心设定、总纲与人物', target: '总纲 + 设定 + 主角与必要配角',
                      badge: !step1Ok ? '前置未验收' : (step2Ok ? '已验收' : '待验收'), badgeKind: !step1Ok ? 'lock' : (step2Ok ? 'done' : 'todo'),
                      locked: !step1Ok,
                      lockReason: !step1Ok ? '请先完成 Step 1 验收（设定/00-立意与定位.md ≥ 30 字）' : '',
                      checks: [
                        { label: '总纲/大纲', ok: hasOutline },
                        { label: '核心设定', ok: hasWorldSetting },
                        { label: '主角+必要配角 (' + readyChars + '/2)', ok: hasChars },
                      ],
                      actions: [
                        { label: '派设定官+人物官出总纲/设定与人设', prompt: '请加载 write-pipeline 技能，针对当前项目《' + pName + '》（目录：' + pDir + '）执行【第2步：核心设定、总纲与核心人物】。先核验 设定/00-立意与定位.md 已完成，再并行派发 agent-outline（产出 设定/01-总纲.md 与 设定/世界背景.md）和 agent-character（至少产出 1 名主角 + 1 名必要配角档案至 人物/），回报后汇总给我确认，确认前不要写盘。' },
                        { label: '补充必要配角档案', prompt: '请加载 write-pipeline 技能，针对当前项目《' + pName + '》（目录：' + pDir + '）派发 agent-character 补充必要配角人物卡（写入 人物/<人名>.md），回报后交我确认。' },
                      ],
                    },
                    {
                      key: 'step3', num: '3', title: '单卷卷纲与情节线', target: '设定/02-卷纲-*.md + 设定/情节线.md',
                      badge: !step2Ok ? '前置未验收' : (step3Ok ? '已验收' : '待验收'), badgeKind: !step2Ok ? 'lock' : (step3Ok ? 'done' : 'todo'),
                      locked: !step2Ok,
                      lockReason: !step2Ok ? ('请先完成 Step 2 验收，尚缺：' + (!step1Ok ? 'Step 1 立意与定位、' : '') + step2Missing.join('、')) : '',
                      checks: [
                        { label: '单卷卷纲 (02-卷纲-*.md)', ok: hasVolumeOutline },
                        { label: '情节线 (设定/情节线.md)', ok: hasPlotline },
                      ],
                      actions: [
                        { label: '派设定官出本卷卷纲与情节线', prompt: '请加载 write-pipeline 技能，针对当前项目《' + pName + '》（目录：' + pDir + '）执行【第3步：单卷卷纲与情节线】。先核验 Step 2 全部必要文件齐备，再派发 agent-outline 起草当前 1 卷的卷纲（设定/02-卷纲-<卷名>.md）并补全主/支线（设定/情节线.md），回报后由你汇总给我确认后再落盘。' },
                      ],
                    },
                    {
                      key: 'step4', num: '4', title: '滚动章纲（每次 5 章）', target: '设定/03-章纲-*.md',
                      badge: !step3Ok ? '前置未验收' : '实时复用', badgeKind: !step3Ok ? 'lock' : 'reuse',
                      locked: !step3Ok,
                      lockReason: !step3Ok ? ('请先完成 Step 1~3 验收，Step 3 尚缺：' + (step3Missing.length > 0 ? step3Missing.join('、') : '前置步骤')) : '',
                      actions: [
                        { label: '派设定官+技巧官出 5 章细纲', prompt: '请加载 write-pipeline 技能，针对当前项目《' + pName + '》（目录：' + pDir + '）执行【第4步：滚动章纲】。先核验前三步文件齐备，派发 agent-outline 一次只出接下来 5 章细纲，再派发 agent-critic 检查冲突与钩子，汇总给我确认后再落盘。' },
                      ],
                    },
                    {
                      key: 'step5', num: '5', title: '单章正文与三方会审', target: volsList.length + ' 卷 / ' + totalChapters + ' 章',
                      badge: !step3Ok ? '前置未验收' : '实时复用', badgeKind: !step3Ok ? 'lock' : 'reuse',
                      locked: !step3Ok,
                      lockReason: !step3Ok ? ('请先完成 Step 1~3 验收，Step 3 尚缺：' + (step3Missing.length > 0 ? step3Missing.join('、') : '前置步骤')) : '',
                      actions: [
                        { label: '派主笔写 1 章 + 三方会审', prompt: '请加载 write-pipeline 技能，针对当前项目《' + pName + '》（目录：' + pDir + '）执行【第5步：单章正文】。先读齐总纲、本卷卷纲、情节线、对应章纲、出场人物卡与 设定/99-前情与伏笔.md，派发 agent-writer 写 1 章初稿，随后并行派发 agent-outline、agent-character、agent-critic 三方只读审稿，把初稿与《三方会诊单》汇总给我确认。' },
                        { label: '三方会审当前章', prompt: '请加载 write-pipeline 技能，针对当前项目《' + pName + '》当前章节' + (file ? '「' + (file.title || file.name) + '」（' + file.path + '）' : '') + '，并行派发 agent-outline、agent-character、agent-critic 只读审稿，汇总《三方会诊单》给我，不要直接修改文件。' },
                        { label: '定稿更新前情', prompt: '请加载 write-pipeline 技能，确认项目《' + pName + '》当前章节定稿，并行派发 agent-outline 与 agent-character 提取本章摘要、伏笔与人物状态变化，回报后由你用 doclib_write 更新 设定/99-前情与伏笔.md 与相关人物卡。' },
                      ],
                    },
                  ],
                })
              })())
            : h(WritingDoc, {
            t,
            reader: readerCfg,
            /* 阅读设置回调（同上） */
            onReader: (cfg) => setReaderCfg(cfg),
            project,
            file,
            isCharacterDoc: Boolean(file && typeof file.path === 'string' && file.path.includes('/人物/')),
            characterRole: (() => {
              if (!file || typeof file.path !== 'string' || !file.path.includes('/人物/')) return ''
              const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(draft || ''))
              if (m) {
                for (const line of m[1].split(/\r?\n/)) {
                  const rm = /^\s*定位\s*[:：]\s*(.*)$/.exec(line)
                  if (rm) return rm[1].trim()
                }
              }
              const list = project && Array.isArray(project.characters) ? project.characters : []
              const found = list.find((c) => c && c.path === file.path)
              return found && found.role ? found.role : ''
            })(),
            onChangeCharacterRole: async (nextRole) => {
              if (!project || !file || typeof file.path !== 'string' || !file.path.includes('/人物/')) return
              const charFile = file.path.split('/人物/')[1] || ''
              if (!charFile) return
              try {
                const res = await vaultApiPost('/write-set-character-role', {
                  path: project.path,
                  name: charFile,
                  role: nextRole,
                })
                if (res && typeof res.text === 'string') {
                  setFile((cur) => (cur ? { ...cur, text: res.text, mtime: res.mtime || cur.mtime } : cur))
                  setDraft(res.text)
                }
                await loadProject(project.path, { keepOpen: true })
                flash(nextRole ? ('已设为「' + nextRole + '」') : '已清空人物定位')
              } catch (err) {
                setError(messageOf(err))
              }
            },
            mode,
            dirty,
            saveState,
            error,
            aiBusy,
            onFormat: applyFormat,
            onAssist: (how) => void sendToAssist(how),
            /* ReaderBar 的三个回调（2026-11-18） */
            onCopyAll: () => void copyAll(),
            onFind: openFind,
            onInsertImage: () => {
              const sel = editorRef.current ? readSelectionIn(editorRef.current) : null
              void pickImageFromVault((rel, name) => {
                const alt = String(name || 'image').replace(/\.[^.]+$/, '')
                const snippet = `![${alt}](${rel})`
                setDraft((prev) => insertImageSnippet(prev, snippet, sel))
                if (typeof props.onVaultMutated === 'function') props.onVaultMutated()
              }, (err) => setError(messageOf(err)))
            },
            onAutoFormat: () => {
              setDraft((prev) => autoFormatMarkdown(prev))
            },
            /* 历史版本恢复后重读正文（2026-11-19） */
            onReloadDoc: (path) => void reloadDoc(path),
            /* 标题原地改名（2026-11-19）：编辑模式下点标题变输入框 */
            titleEdit,
            onTitleStart: startTitleEdit,
            onTitleChange: (value) => setTitleEdit({ value }),
            onTitleCommit: commitTitleEdit,
            onTitleCancel: closeTitleEdit,
            /* 阅读态双击进编辑（2026-11-22 大王要求） */
            editor: h(MdEditorSurface, {
              key: 'wbg-edit-surface',
              className: 'wbg-editor-surface',
              editorRef,
              draft,
              mdPreview,
              onAfterBlur: () => { void save(true) },
            }),
          }),
          /* 正文 | 助手 分隔线（控制台单面板模式下隐藏） */
          consoleOpen ? null : h(Splitter, {
            className: 'wbg-split',
            width: asideW,
            applyWidth: setAsideW,
            min: 200,
            max: 640,
            dir: 'left',
          }),
          /* 浮动加号已移除：挪进上面的「项目」标题行 */
          /* 新建项目输入条已挪进左栏 WritingList（贴着「项目 ＋」显示，2026-11-18） */
          notice !== '' ? h('div', { className: 'wbg-toast' }, notice) : null,
          mdPreview.renderMenu(),
          h(BoardAssistant, {
            t,
            ctx: props.ctx,
            root,
            /* 板块标记 + 项目隔离：每本书一个独立写作助手会话（2026-11-27） */
            actionRef: assistantRef,
            onStatusChange: setAssistantStatus,
            boardKey: 'write',
            scopeId: activeProject,
            requireScope: true,
            titleKey: 'writeAssistant',
            placeholderKey: 'writeInput',
            tasks: [],
            getContext: () => {
              if (!project && !file) return null
              const sel = file ? readSelection() : null
              const ex = file ? buildContextExcerpt(draft, sel, mdPreview.caretGlobal()) : { excerpt: '', excerptMode: 'empty' }
              let docKind = ''
              let volumeTitle = ''
              if (file && typeof file.path === 'string') {
                if (file.path.indexOf('/正文/') >= 0) {
                  docKind = '正文章节'
                  const parts = file.path.split('/正文/')[1] || ''
                  if (parts.includes('/')) volumeTitle = parts.split('/')[0]
                } else if (file.path.indexOf('/设定/') >= 0) {
                  docKind = '设定'
                } else if (file.path.indexOf('/人物/') >= 0) {
                  docKind = '人物'
                }
              }
              return {
                projectTitle: project ? (project.title || project.name) : '',
                projectPath: project ? project.path : '',
                volumeTitle,
                docKind,
                fileTitle: file ? (file.title || file.name) : '',
                filePath: file ? file.path : '',
                words: file ? writeWordCount(draft) : 0,
                dirty: !!file && file.text !== draft,
                ...ex,
              }
            },
            canApply: !!file && file.readOnly !== true,
            activeRef: file
              ? {
                kind: file.path.indexOf('/正文/') >= 0 ? '正文章节' : (file.path.indexOf('/设定/') >= 0 ? '设定' : (file.path.indexOf('/人物/') >= 0 ? '人物' : '文件')),
                label: file.title || file.name,
                path: file.path,
                words: writeWordCount(draft),
                dirty: file.text !== draft,
              }
              : (project ? { projectOnly: true, label: project.title || project.name, path: project.path } : null),

            onApplyText: (applyMode, incoming) => {
              if (!file || file.readOnly === true || typeof incoming !== 'string' || incoming.trim() === '') return false
              const textToInsert = incoming.trim()
              const source = draft
              const sel = readSelection()
              let next = source
              let caret = source.length
              if (applyMode === 'replace') {
                if (!sel || sel.end <= sel.start) { flash(t('assistNeedSelection')); return false }
                next = source.slice(0, sel.start) + textToInsert + source.slice(sel.end)
                caret = sel.start + textToInsert.length
              } else if (applyMode === 'insert') {
                const at = sel ? sel.start : Math.max(0, Math.min(mdPreview.caretGlobal(), source.length))
                next = source.slice(0, at) + textToInsert + source.slice(at)
                caret = at + textToInsert.length
              } else {
                const sep = source.trimEnd() === '' ? '' : '\n\n'
                next = source.trimEnd() + sep + textToInsert
                caret = next.length
              }
              mdPreview.pushUndo()
              setDraft(next)
              requestAnimationFrame(() => {
                if (editorRef.current) mdPreview.paint(next, caret)
              })
              flash(t('assistApplied'))
              return true
            },
            onTurnEnd: () => {
              if (activeProject !== '') void loadProject(activeProject, { keepOpen: true })
              if (!file) return
              void vaultApiGet('/file?path=' + encodeURIComponent(file.path)).then((fresh) => {
                if (!fresh || fresh.mtime === file.mtime) return
                if (file.text !== draft) return
                const nextText = typeof fresh.text === 'string' ? fresh.text : ''
                setFile({ ...file, text: nextText, mtime: fresh.mtime })
                setDraft(nextText)
                flash(t('assistDiskSynced'))
              }).catch(() => {})
            },
            /* 右栏上半区：当前正文的标题目录（点一条滚到那一行） */
            outlineCount: outlineItems.filter((item) => item.kind !== 'vol').length,
            outline: (ctx) => h(BoardOutline, {
              t,
              titleKey: 'tocPanel',
              emptyKey: file === null ? 'tocEmptyNoDoc' : 'tocEmpty',
              items: outlineItems,
              activeId: outlineActive,
              fold: ctx.fold,
              folded: ctx.folded,
              height: ctx.height,
              onToggle: ctx.onToggle,
              onPick: (item) => {
                setOutlineActive(item.id)
                const surface = editorRef.current
                if (!surface) return
                const target = surface.querySelector('.md-line[data-line="' + item.line + '"]')
                if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' })
              },
            }),
            style: consoleOpen ? { display: 'none' } : { width: asideW + 'px' },
          }),
        )
      }

    // ── 样式（只用主题变量，亮暗自动跟随） ──────────────────────────────────

    const CSS = `
.dn-root { width: 100%; height: 100%; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.dn-header { display: flex; align-items: center; gap: 12px; padding: 12px 24px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dn-title { flex: 1; min-width: 0; margin: 0; font-size: 15px; font-weight: 500; letter-spacing: .01em; }
.dn-group-row-confirm .dn-confirm { width: 100%; justify-content: flex-end; }

.dn-confirm { display: flex; gap: 6px; }
.dn-btn { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; padding: 4px 8px; border-radius: 8px; cursor: pointer; }
.dn-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.dn-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.dn-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.dn-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.dn-libheader { gap: 16px; }

/*
 * 板块切换（2026-11-18 大王要求：做大 + 三个板块分色）。
 *
 * 尺寸：圆 48、图标内边距 11、标签 12.5px —— 原来 40/8/10 偏小。
 * 配色：三个板块各一个强调色，全部取主题变量，不自造颜色：
 *   素材库 蓝（brand-primary）· 文案台 琥珀（warn）· 写作台 绿（success）
 * 未选中：彩色描边 + 淡彩图标；选中：实心 + 白图标。
 */

.wb-sw {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  /* 做宽：给标签留余量，三个按钮视觉等宽 */
  min-width: 72px;
  padding: 2px 8px;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
  border-radius: 50%;
  /* 每个板块的强调色，默认取品牌色，下面按时板覆盖 */
  --wb-accent: var(--dsw-alias-brand-primary);
}
.wb-sw[data-board="copy"] { --wb-accent: var(--dsw-alias-state-warn-primary); }

/* 图标圆：比原来大一圈（48），描边用板块色 */
.wb-sw-icon {
  width: 48px;
  height: 48px;
  padding: 11px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--wb-accent) 38%, transparent);
  background: color-mix(in srgb, var(--wb-accent) 10%, var(--dsw-alias-bg-layer-1));
  color: var(--wb-accent);
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: background .15s, border-color .15s, color .15s;
}

/* 标签：10 -> 12.5px，未选中用板块色（够亮但不刺眼） */
.wb-sw-label {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.25;
  letter-spacing: .01em;
  color: color-mix(in srgb, var(--wb-accent) 78%, var(--dsw-alias-label-primary));
  white-space: nowrap;
}

/* hover：底色加深一档 */
.wb-sw:hover .wb-sw-icon {
  background: color-mix(in srgb, var(--wb-accent) 20%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--wb-accent) 60%, transparent);
}

/* 选中：实心板块色 + 反白图标 + 标签同色加粗 */
.wb-sw[data-active="true"] .wb-sw-icon {
  background: var(--wb-accent);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base));
}
.wb-sw[data-active="true"] .wb-sw-label {
  color: var(--wb-accent);
  font-weight: 700;
}

/* ── 顶栏动作按钮（打开文件夹 / 刷新 / 回收站）────────────────────────────
   照 .wb-sw 的规格：圆形 40px 图标 + 下方 10.5px 小字，
   让动作按钮和板块切换按钮视觉上是一套（2026-11-18 大王要求）。 */
/* 顶栏分组竖线：板块切换 ｜ 动作+上下文 ｜ 回收站 */
.wb-hsep { flex: none; width: 1px; height: 20px; background: var(--dsw-alias-border-l1); margin: 0 2px; }
/* 次要动作组：打开文件夹 / 刷新（并排，32px 高，与选择器同高） */
.wb-actions { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
/* 紧凑图标按钮：32px 方形圆角，与工作区选择器同高 */
/* 顶栏图标按钮（2026-11-18 需求8）：去掉边框，只留 hover 底色 */
.wb-iconbtn {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background .15s, color .15s;
}
.wb-iconbtn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.wb-iconbtn[data-active="true"] { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-bg-base); }
.wb-iconbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }

/* .wb-action（旧的「圆+文字」动作按钮）保留：万一别处还用 */
.wb-action { display: flex; flex-direction: column; align-items: center; gap: 4px; flex: 0 0 auto; border: 0; background: none; padding: 0; font: inherit; cursor: pointer; white-space: nowrap; }
.wb-action-icon { width: 40px; height: 40px; padding: 8px; box-sizing: border-box; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); display: grid; place-items: center; transition: background .15s, color .15s, border-color .15s; }
.wb-action-icon svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.wb-action-label { font-size: 10px; line-height: 1.3; /* 同上：导航标签 */ color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.wb-action:hover .wb-action-icon { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
.wb-action:hover .wb-action-label { color: var(--dsw-alias-label-secondary); }
.wb-action[data-active="true"] .wb-action-icon { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-bg-base); }
.wb-action[data-active="true"] .wb-action-label { color: var(--dsw-alias-label-primary); font-weight: 600; }
.wb-action:focus-visible { outline: none; }
.wb-action:focus-visible .wb-action-icon { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
/* 选择器：包一层定位上下文，弹出层挂在它下面 */
.wb-ws-wrap { position: relative; flex: none; }
/*
 * 工作台区域选择器（2026-11-18 需求8）：
 * 原来 margin-left: auto 靠右，改成两侧 auto 让它水平居中。
 */
.wb-ws {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  max-width: 180px;
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
  transition: background .15s ease, border-color .15s ease, color .15s ease;
}
.wb-ws:hover { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l3); color: var(--dsw-alias-label-primary); }
.wb-ws[data-open="true"] { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); }
/* 弹出层：与文案台/素材库同样的面板观感（描边 + 浮起） */
.wb-ws-pop { position: absolute; right: 0; top: calc(100% + 6px); z-index: 60; width: 420px; max-width: 70vw; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); box-shadow: 0 10px 30px rgba(0, 0, 0, .28); }
.wb-ws-pop-h { font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.wb-ws-input { width: 100%; box-sizing: border-box; height: 30px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; }
.wb-ws-input:focus { border-color: var(--dsw-alias-brand-primary); }
.wb-ws-err { font-size: 11px; color: var(--dsw-alias-state-error-primary); }
.wb-ws-actions { display: flex; justify-content: flex-end; gap: 8px; }
.wb-ws-btn { height: 26px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; }
.wb-ws-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.wb-ws-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.wb-ws-icon { width: 13px; height: 13px; flex: none; fill: none; stroke: var(--dsw-alias-label-tertiary); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.wb-ws-k { color: var(--dsw-alias-label-tertiary); flex: none; }
.wb-ws-name { color: inherit; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-ws-path { flex: 0 1 auto; min-width: 0; max-width: 320px; font-family: "SF Mono", Consolas, monospace; font-size: 11px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-ws-tag { font-size: 10px; color: var(--dsw-alias-brand-primary); border: 1px solid var(--dsw-alias-border-l3); border-radius: 4px; padding: 0 4px; flex: none; }
.wb-ws-caret { width: 13px; height: 13px; flex: none; fill: none; stroke: var(--dsw-alias-label-tertiary); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.wb-body { flex: 1; min-height: 0; display: flex; position: relative; }
.wb-pane { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.wb-pane[hidden] { display: none !important; }
.wb-pane-split { flex-direction: row; }
.wb-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.wb-aside { width: 268px; flex: none; min-height: 0; display: flex; flex-direction: column; gap: 12px; padding: 12px; border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-module-platform); }
.wb-aside-block { display: flex; flex-direction: column; min-height: 0; }
.wb-aside-grow { flex: 1; }
.wb-aside-h { display: flex; align-items: center; gap: 6px; padding: 0 2px 8px; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.wb-aside-t { flex: 1; min-width: 0; }
.wb-aside-n { font-size: 10px; font-weight: 400; color: var(--dsw-alias-label-tertiary); }
.wb-outline { display: flex; flex-direction: column; gap: 2px; overflow: hidden; }
.wb-outline-row { display: flex; align-items: center; gap: 6px; padding: 6px 6px; border-radius: 6px; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-secondary); }
.wb-outline-row[data-indent="1"] { padding-left: 24px; }
.wb-outline-row[data-active="true"] { color: var(--dsw-alias-label-primary); font-weight: 600; background: var(--dsw-alias-bg-layer-1); }
.wb-outline-dot { width: 4px; height: 4px; border-radius: 50%; flex: none; background: var(--dsw-alias-label-dimmed); }
.wb-outline-row[data-active="true"] .wb-outline-dot { background: var(--dsw-alias-brand-primary); }
.wb-outline-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-assistant-empty { flex: 1; min-height: 60px; display: flex; align-items: center; justify-content: center; padding: 12px; border: 1px dashed var(--dsw-alias-border-l3); border-radius: 8px; font-size: 11px; line-height: 1.7; color: var(--dsw-alias-label-tertiary); text-align: center; }
.wb-empty { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 24px; }
.wb-empty-card { max-width: 380px; text-align: center; }
.wb-empty-title { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.wb-empty-body { margin: 0; font-size: 12px; line-height: 1.75; color: var(--dsw-alias-label-secondary); }
.vp-pad { padding: 16px; }
.vp-hint { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.7; }
.dn-btn-sm { font-size: 12px; padding: 2px 8px; }
.vp-treehead { display: flex; align-items: center; gap: 6px; padding: 2px 4px 6px; margin-bottom: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1);
  /* 标题行的下拉要浮在下面树列表之上（2026-11-18） */ position: relative; z-index: 20; }
/* 2026-11-18：标题不再撑满整行（原来 flex:1 把加号推到行尾）。
   改成「按内容宽度」，加号紧跟其后；超长时才省略。 */
.vp-treehead-title { flex: 0 1 auto; min-width: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 标题之后的那个文字按钮（展开/收起）用 auto 左边距顶到行尾 */
/* 2026-11-26：标题右侧的 ＋ 已删除，选择器不再经过 .vp-newinline */
.vp-treehead-title + .vp-treehead-btn { margin-left: auto; }
.vp-treehead-btn { border: 0; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; padding: 2px 4px; border-radius: 4px; cursor: pointer; white-space: nowrap; }
.vp-treehead-btn:hover { color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
/* 搜索框：对齐文案台 .cb-search（描边容器 + 图标 + 透明 input） */
.vp-search { display: flex; align-items: center; gap: 6px; height: 30px; box-sizing: border-box; padding: 0 8px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font-size: 12px; }
.vp-search-ic { width: 13px; height: 13px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.vp-search-field { flex: 1; min-width: 0; border: 0; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; padding: 0; }
.vp-search-field::placeholder { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.vp-search:focus-within { border-color: var(--dsw-alias-brand-primary); }
.vp-resultlist { display: flex; flex-direction: column; gap: 2px; overflow-y: auto; }
.vp-resultrow { display: flex; flex-direction: column; gap: 2px; width: 100%; box-sizing: border-box; text-align: left; padding: 6px 8px; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; cursor: pointer; }
.vp-resultrow:hover { background: var(--dsw-alias-bg-layer-2); }
.vp-resultname { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vp-resultexcerpt { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vp-iconbtn { border: 1px solid transparent; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; line-height: 1; min-width: 28px; height: 26px; padding: 0 6px; border-radius: 6px; cursor: pointer; }
.vp-iconbtn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.vp-iconbtn:disabled { opacity: .4; cursor: default; }
.vp-icon-danger:hover { color: var(--dsw-alias-state-error-primary); }
/* .vp-icon-rename 已删：标题旁的 ✎ 改名按钮已移除，改名统一走左栏右键菜单。 */
.vp-ext { flex: 0 0 auto; font-size: 18px; font-weight: 700; color: var(--dsw-alias-label-secondary); padding-right: 2px; }
.vp-doctitle { max-width: 70%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; border: 0; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 22px; font-weight: 700; letter-spacing: .01em; line-height: 1.3; padding: 2px 6px; border-radius: 6px; cursor: text; }
/* 目录标题里的名字（2026-11-24）：原来这里只有一个 folder 图标，名字没画出来 */
.vp-docname { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vp-docname,
.vp-doctitle .vp-docname,
.vp-doctitle-static .vp-docname { color: inherit; font: inherit; }
.vp-doctitle-static { cursor: default; } .vp-doctitle:hover:not(.vp-doctitle-static) { background: var(--dsw-alias-bg-layer-2); }

.vp-savestate { font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; margin-right: 4px; }

.vp-movebar { align-items: flex-start; position: relative; z-index: 31; background: var(--dsw-alias-bg-layer-1); }
.vp-moveoverlay { position: fixed; inset: 0; z-index: 30; background: transparent; }
.vp-movetitle { flex: 0 0 100%; margin-bottom: 2px; }
.vp-movelist { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; max-height: 220px; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 4px; background: var(--dsw-alias-bg-layer-2); }
.vp-movetarget { display: flex; align-items: center; gap: 6px; width: 100%; box-sizing: border-box; border: 0; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; text-align: left; padding: 4px 8px; border-radius: 6px; cursor: pointer; }
.vp-movetarget:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary); }
.vp-movetarget:disabled { cursor: default; opacity: .55; }
.vp-moveicon { flex: 0 0 auto; font-size: 12px; }
.vp-movename { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vp-movecurrent { flex: 0 0 auto; font-size: 11px; color: var(--dsw-alias-label-secondary); }
/* 区域分隔线（2026-11-18 大王要求：文案台/写作台可拖宽） */
.cb-split, .wbg-split {
  flex: 0 0 6px;
  cursor: col-resize;
  background: transparent;
  position: relative;
  z-index: 2;
}
.cb-split::after, .wbg-split::after {
  content: "";
  position: absolute;
  top: 0; bottom: 0; left: 2px; right: 2px;
  background: transparent;
  transition: background .12s ease;
}
.cb-split:hover::after, .wbg-split:hover::after {
  background: var(--dsw-alias-brand-primary);
  opacity: .45;
}
/*
 * 拖动期间关掉宽度过渡（2026-11-18）。
 * .cb-aside 原本有 transition: width .16s —— 拖的时候每次 mousemove
 * 都走一遍过渡，手感发黏。拖动时给 body 挂这个类，松手就摘。
 */
body.dsh-resizing, body.dsh-resizing * {
  transition: none !important;
  user-select: none !important;
  cursor: col-resize !important;
}

/* hover 反馈挪到素材库那段的 .vp-splitter::before（2026-11-26）：
   以前 hover 整条填品牌色，和常显细线叠在一起会糊，改由那条细线自己变粗变亮。 */
.vp-tree-row { display: flex; align-items: center; gap: 6px; width: 100%; box-sizing: border-box; padding: 5px 8px; border: 0; border-radius: 6px; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; transition: background-color .12s ease; }
/* 树节点右键菜单（2026-11-18）：fixed 定位避免被树面板 overflow 裁掉 */
.vp-ctxmenu { position: fixed; z-index: 200; min-width: 168px; padding: 4px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); box-shadow: 0 10px 30px rgba(0, 0, 0, .35); box-sizing: border-box; }
.vp-ctxmenu-h { padding: 6px 8px 4px; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-bottom: 1px solid var(--dsw-alias-border-l1); margin-bottom: 2px; }
.vp-ctxmenu-item { display: block; width: 100%; box-sizing: border-box; text-align: left; padding: 6px 8px; border: 0; border-radius: 4px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 1.35; white-space: nowrap; cursor: pointer; }
.vp-ctxmenu-item:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.vp-ctxmenu-item:disabled { opacity: .38; cursor: default; }
.vp-ctxmenu-item:disabled:hover { background: none; color: var(--dsw-alias-label-secondary); }
.vp-ctxmenu-danger:hover { color: var(--dsw-alias-state-error-primary); }
.vp-ctxmenu-sep { display: block; height: 1px; margin: 4px 2px; background: var(--dsw-alias-border-l1); }

/* ── 图标尺寸（Lucide SVG，2026-11-18）───────────────────────────────
   原来树/工具条里是 emoji，靠 font-size 撑大小；换成 SVG 后要显式宽高。
   默认 16px；lg 用于空状态大图标；xs 用于勾选态。 */
.wb-ic { width: 16px; height: 16px; flex: none; }
.wb-ic-lg { width: 20px; height: 20px; flex: none; }
.wb-ic-xs { width: 12px; height: 12px; flex: none; }

.vp-tree-row:hover { background: var(--dsw-alias-bg-layer-2); }
.vp-tree-row[data-active="true"] { background: var(--dsw-alias-bg-layer-2); }
.vp-tree-row[data-active="true"] .vp-tree-name { color: var(--dsw-alias-brand-primary); font-weight: 600; }
.vp-tree-caret { flex: 0 0 auto; width: 12px; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.vp-tree-icon { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 16px; color: var(--dsw-alias-label-tertiary); }
.vp-tree-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 缩进参考线（2026-11-26 大王要求）：文件夹套文件夹时分不清层级，
   所以每深一层画一根 1px 竖线。线用绝对定位的 span 画在行内左侧，
   不吃 flex 布局、不影响各行现有的 paddingLeft 缩进公式。 */
.vp-tree-row { position: relative; }
.vp-guides { position: absolute; top: -2px; bottom: -2px; display: flex; pointer-events: none; }
.vp-guide { flex: 0 0 14px; border-left: 1px solid var(--dsw-alias-border-l1); opacity: .6; }
/* 目录与文件同字号（shadcn 原则：靠图标区分，不靠加粗放大）。
   原来目录 700/15px，比文件大一档，看着笨重。 */
.vp-tree-row[data-kind="dir"] .vp-tree-name { font-weight: 500; }
/* 目录行平时仍是一颗浅胶囊（2026-11-24 那版保留：浅底 + 8px 圆角），
   但「选中」不再整颗填成实心品牌色（2026-11-26 大王改定：文件夹的选中要和文件一模一样，
   只有名字变亮，不要整个框背景都亮起来）。所以选中态只把底色换成和文件行同一档的
   --dsw-alias-bg-layer-2，名字走通用的 [data-active="true"] .vp-tree-name 变品牌色加粗，
   左边 3px 品牌竖条也交给全局那条规则 —— 图标和箭头不再反白。
   0,2,0 + [data-active] 的特异性要高于上面那条 0,2,0，否则浅底会把选中态盖掉。 */
.vp-tree-row[data-kind="dir"] { margin: 2px 0; border-radius: var(--dsw-radius-sm, 8px); background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); }
.vp-tree-row[data-kind="dir"]:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.vp-tree-row[data-kind="dir"][data-active="true"] { background: var(--dsw-alias-bg-layer-2); }
.vp-tree-row[data-kind="dir"][data-active="true"] .vp-tree-name { font-weight: 600; }
/* 原地改名的树行（2026-11-19）：整行换成 div，只剩输入框能动，所以不要 hover 底色 */
.vp-tree-row-edit { cursor: default; background: transparent; }
.vp-tree-input { flex: 1 1 auto; min-width: 0; box-sizing: border-box; padding: 0 6px; margin: -1px 0; border: 1px solid var(--dsw-alias-brand-primary); border-radius: var(--dsw-radius-sm, 8px); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: inherit; outline: none; }
/* 三个固定库：用库别图标，名字再加一点分量，和普通文件夹区分开 */
.vp-tree-icon-lib { font-size: 13px; line-height: 1; }
/*
 * 新建命名行的「确定 / 取消」（2026-11-24 大王要求：所有新建都要确认才落盘）。
 * 素材区、文案区共用这两个类。原来只有渲染没有样式，会退化成浏览器默认按钮。
 * 尺寸与写作区 .wbg-newproj-go / -x 对齐：26px 高、6px 圆角、11px 字、1px 描边。
 */
.vp-newrow-go, .vp-newrow-x {
  flex: none;
  height: 22px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
}
.vp-newrow-go { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.vp-newrow-go:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.vp-newrow-x:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
/* 新建命名行右侧的小字提示（2026-11-24）：告诉用户「不写名字就不会建」 */
.vp-newrow-hint { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
/* 固定库的改名按钮置灰（点了也没用，但保留位置不跳动） */
.vp-iconbtn-off { opacity: .3; pointer-events: none; }
/*
 * 素材库固定分类行（2026-11-22 大王选定方案 B「图标胶囊」）：
 * 每个分类做成一张小卡片 —— 1px 描边 + 8px 圆角 + 卡片底，配上类型图标和圆角计数徽章。
 * 与写作区的「设定 / 正文」两个分区同构（那边也是胶囊），三个板块的左栏因此是同一套语言。
 * 选中态用「描边变品牌色 + 左侧 3px 竖条」，不用整行铺底色 —— 胶囊本身已经有底色了。
 */
/* ── 五个固定分组各配一个强调色（2026-11-24 大王要求：和普通文件夹区别开）────
 * 只用主题的语义色令牌，不写死色值：亮色/深色两套主题由主题自己翻转。
 * 变量挂在行上，图标、标题、底色、选中竖条共用一份，改一处全变。 */
.vp-group-row[data-group="视频"] { --vp-group-accent: var(--dsw-alias-state-error-primary, var(--dsw-alias-brand-primary)); }
.vp-group-row[data-group="音频"] { --vp-group-accent: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
.vp-group-row[data-group="图片"] { --vp-group-accent: var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary)); }
.vp-group-row[data-group="笔记"] { --vp-group-accent: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary)); }
.vp-group-row[data-group="电子书"] { --vp-group-accent: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }

/* 素材区五固定分组（2026-11-26 方案 A + 放大至 14px：明确大于下级 12.5px 子文件夹） */
.vp-group-row { display: flex; align-items: center; gap: 7px; margin: 6px 2px 2px; padding: 6px 8px; min-height: 32px; box-sizing: border-box; border: 0; border-radius: 6px; background: transparent; font-size: 14px; font-weight: 650; letter-spacing: .01em; color: var(--dsw-alias-label-primary); cursor: pointer; transition: background .12s ease, color .12s ease; }
.vp-group-row:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.vp-group-row[data-active="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); box-shadow: inset 2px 0 0 0 var(--dsw-alias-brand-primary); }
.vp-group-row .vp-tree-caret { flex: none; width: 11px; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.vp-group-ic { flex: none; display: inline-flex; align-items: center; color: color-mix(in srgb, var(--vp-group-accent, var(--dsw-alias-label-secondary)) 78%, var(--dsw-alias-label-secondary)); }
.vp-group-ic .wb-ic { width: 17px; height: 17px; }
.vp-group-t { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vp-group-n { flex: none; padding: 0 2px; font-size: 11px; font-weight: 400; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.vp-group-add { flex: none; margin-left: auto; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font-size: 13px; line-height: 1; cursor: pointer; opacity: 0; transition: opacity .12s ease, background .12s ease, color .12s ease; }
.vp-group-row:hover .vp-group-add, .vp-group-add:focus-visible, .vp-group-add[data-open="true"] { opacity: 1; }
.vp-group-add:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-brand-primary); }
.vp-group-add[data-open="true"] { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-brand-primary); }
/* 同级文件夹拖拽排序反馈：拖起半透明，目标上下边缘 2px 品牌色指示线 */
.vp-tree-row[data-dragging="true"] { opacity: .42; }
.vp-tree-row[data-drop="before"]::after, .vp-tree-row[data-drop="after"]::after { content: ""; position: absolute; left: 8px; right: 8px; height: 2px; background: var(--dsw-alias-brand-primary); pointer-events: none; z-index: 5; }
.vp-tree-row[data-drop="before"]::after { top: -1px; }
.vp-tree-row[data-drop="after"]::after { bottom: -1px; }

/* ── 搜索框 + 收起左栏按钮同一行（2026-11-24 大王要求：按钮挪到搜索栏右侧）──────
 * 三个板块结构一致：外层 searchrow 负责外边距与横排，里面的搜索框改成 margin:0 + flex:1。
 * 素材库那条 .vp-tree .vp-search 的外边距规则排在文件更后，所以这里必须写三层选择器压过它，
 * 否则搜索框会同时吃两套外边距、把折叠按钮挤出行外。 */
.vp-searchrow, .cb-searchrow, .wbg-searchrow { display: flex; align-items: center; gap: 6px; flex: none; }
.vp-tree .vp-searchrow { margin: 12px 12px 6px; }
.cb-searchrow { margin: 12px 12px 4px; }
.wbg-searchrow { margin: 12px 12px 4px; }
.cb-searchrow .cb-fold, .wbg-searchrow .cb-fold, .vp-searchrow .cb-fold { margin-left: 0; }
.vp-tree .vp-searchrow .vp-search, .cb-searchrow .cb-search, .wbg-searchrow .wbg-search { margin: 0; flex: 1 1 auto; min-width: 0; }
.vp-tree-empty { font-size: 12px; color: var(--dsw-alias-label-secondary); padding: 6px 8px; }

.vp-doc { display: flex; flex-direction: column; flex: 1; min-height: 0; padding: 12px 24px 16px; gap: 8px; }

/* 复制路径按钮已删（2026-11-22 大王要求）：入口改到左栏右键菜单 */
.vp-read { flex: 1; min-height: 0; overflow-y: auto; font-size: 15px; line-height: 1.85; padding-right: 24px; }.vp-read .v-h { margin: 16px 0 8px; font-weight: 650; line-height: 1.35; color: var(--dsw-alias-brand-primary); }
.vp-read .v-h:first-child { margin-top: 0; }
.vp-read .v-h1 { font-size: 22px; border-bottom: 1px solid var(--dsw-alias-border-l1); padding-bottom: 6px; }
.vp-read .v-h2 { font-size: 18px; }
.vp-read .v-h3 { font-size: 18px; color: var(--dsw-alias-label-primary); }
.vp-read .v-h4 { font-size: 15px; color: var(--dsw-alias-label-primary); }
.vp-read .v-h5, .vp-read .v-h6 { font-size: 13px; color: var(--dsw-alias-label-secondary); }
.vp-read .v-p { margin: 8px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.vp-read .v-list { margin: 8px 0; padding-left: 24px; }
.vp-read .v-list li { margin: 4px 0; }
.vp-read .v-todo { list-style: none; display: flex; align-items: baseline; gap: 8px; margin-left: -24px; }
.vp-read .v-todobox { flex: 0 0 auto; width: 15px; height: 15px; line-height: 15px; text-align: center; border: 1px solid var(--dsw-alias-border-l2, var(--dsw-alias-border-l1)); border-radius: 4px; font-size: 11px; color: var(--dsw-alias-brand-primary); }
.vp-read .v-todo[data-done="true"] .v-todotext { color: var(--dsw-alias-label-secondary); text-decoration: line-through; }
.vp-read .v-quote { margin: 8px 0; padding: 8px 12px; border-left: 3px solid var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); border-radius: 0 8px 8px 0; color: var(--dsw-alias-label-secondary); }
.vp-read .v-pre { margin: 8px 0; padding: 12px 12px; background: var(--dsw-alias-bg-layer-2); border-radius: 8px; overflow-x: auto; font-size: 13px; line-height: 1.65; }
.vp-read .v-code { background: var(--dsw-alias-bg-layer-2); border-radius: 4px; padding: 2px 4px; font-size: 13px; }
.vp-read .v-pre .v-code { background: none; padding: 0; }
.vp-read .v-hr { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 16px 0; }
.vp-read .v-imgwrap { margin: 12px 0; }
.vp-read .v-img { max-width: 100%; max-height: 480px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); }
/*
 * 视频 / 音频卡片（2026-11-24 大王要求：不在页面里播，交给系统播放器）。
 * 布局照 .vp-imgwrap：整块撑满中栏、内容垂直水平居中，视觉上跟图片预览是一族。
 * 圆角只用 8px（var(--dsw-radius-sm, 8px)）与 56px 方底，颜色只用 --dsw-alias-*。
 */
.vp-media { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; box-sizing: border-box; }
.vp-media-ic { width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; border-radius: var(--dsw-radius-sm, 8px); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }
.vp-media-name { max-width: 420px; font-size: 15px; font-weight: 650; line-height: 1.5; color: var(--dsw-alias-label-primary); text-align: center; word-break: break-all; }
.vp-media-meta { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.vp-media-hint { max-width: 380px; font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); text-align: center; }
.vp-media-go { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border: 0; border-radius: var(--dsw-radius-sm, 8px); background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-inverted, #fff); font: inherit; font-size: 13px; line-height: 1; white-space: nowrap; cursor: pointer; transition: opacity .12s ease; }
.vp-media-go:hover { opacity: .88; }
.vp-imgwrap { flex: 1; display: flex; align-items: center; justify-content: center; padding: 16px; }
.vp-img { max-width: 100%; max-height: 100%; border-radius: 8px; }
.vp-error { font-size: 12px; color: var(--dsw-alias-state-error-primary); }
.vp-error-bar { margin: 8px 16px 0; padding: 8px 12px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 8px; }
.vp-message { margin: 8px 16px 0; padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); }
.vp-deletebar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; margin: 8px 16px 0; padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.vp-pick { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; }
.vp-pick h2 { margin: 0; font-size: 15px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.vp-pick .vp-hint { max-width: 460px; }
.vp-pick-input { width: 100%; max-width: 460px; box-sizing: border-box; padding: 8px 8px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; outline: none; }
.vp-pick-input:focus { border-color: var(--dsw-alias-brand-primary); }

/* ══════════════════════════════════════════════════════════════════════════
   [t7 · 视觉主题] 阅读底色 + 磨砂玻璃　　请勿跨区修改
   前缀 .rt-；本块只新增，不修改上面任何一行。
   ══════════════════════════════════════════════════════════════════════════ */

/* 定位上下文：t5 的划线浮层需要它（队长指定由本块提供）。 */

/* ── 底色变量：唯一真相源 ─────────────────────────────────────────────────
   五个预设全部在这里定义，JS 只传 id（data-rt-bg 属性），不含任何颜色值。
   每个预设都**同时给出 paper 与 ink**，且两者明暗相反 —— 这是「绝不白底白字」
   的结构性保证：不管用户怎么切，字与底永远是一对。

   auto / cream / green（跟随主题）：
     paper 与 ink 都取自主题令牌，body[data-ds-dark-theme] 翻转时两者一起翻转，
     永远不会同向。色偏只以极低比例混入，明暗关系仍由令牌主导。

   white / dark（强制明暗）：
     用 color-scheme + 系统色 Canvas / CanvasText。这是唯一能做到
     「不管当前主题是什么，白就是白、黑就是黑」且**不写死任何 hex** 的办法：
     Canvas 与 CanvasText 由 color-scheme 决定，配对由浏览器保证可读。 */
.dn-reader {
  position: relative;
  --dn-reader-paper: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1, #fff));
  --dn-reader-ink: var(--dsw-alias-label-primary, #1a1a1a);
  --dn-reader-accent: var(--dsw-alias-brand-primary, #4c8dff);
  --dn-reader-soft: color-mix(in srgb, var(--dn-reader-ink) 7%, transparent);
  --dn-reader-tint: transparent;
  --dn-reader-tint-ratio: 0%;
}
.dn-reader[data-rt-bg="white"] {
  color-scheme: light;
  --dn-reader-paper: Canvas;
  --dn-reader-ink: CanvasText;
  --dn-reader-accent: var(--dsw-alias-brand-primary, #4c8dff);
  --dn-reader-tint: transparent;
  --dn-reader-tint-ratio: 0%;
}
.dn-reader[data-rt-bg="dark"] {
  color-scheme: dark;
  --dn-reader-paper: Canvas;
  --dn-reader-ink: CanvasText;
  --dn-reader-accent: color-mix(in srgb, var(--dsw-alias-brand-primary, #4c8dff) 72%, CanvasText);
  --dn-reader-tint: transparent;
  --dn-reader-tint-ratio: 0%;
}
/* 米黄 / 淡绿：只在主题纸面上叠一层极淡色偏，明暗关系仍由主题令牌主导。 */
.dn-reader[data-rt-bg="cream"] { --dn-reader-tint: #f3e7cd; --dn-reader-tint-ratio: 20%; }
.dn-reader[data-rt-bg="green"] { --dn-reader-tint: #cfe8d4; --dn-reader-tint-ratio: 22%; }

/* 最终纸面 = 主题纸面 + 色偏 */

/* ★ 次要色从「纸面」推导，而不是直接取主题的 --dsw-alias-label-secondary。
   实测发现的坑：深色主题下选米黄/淡绿时，色偏把纸面提亮了（#f3e7cd 以 20%
   混入深色底 ≈ #454542），而主题的 secondary 灰是按**原底色**调好的，
   两者于是靠得太近 —— 实测只有 3.30~3.45:1，低于 WCAG AA 的 4.5:1。
   改成 mix(ink 75%, surface) 后，次要色与纸面永远保持固定距离：
   浅色约 7.4:1，深色最差 5.1:1，全部达标。 */

/* ── 纸面层（原磨砂层已按用户要求移除，只保留纯色纸面）───────────────
   ::before 画一张纸，isolation + z-index:-1 把纸压在内容之下。
   不使用 backdrop-filter：用户明确要求去掉磨砂。 */

.dn-reader::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: 8px;
  background: var(--dn-reader-surface);
}

/* ── 文字颜色随底色联动 ───────────────────────────────────────────────────
   只写 color / background，绝不写 font-size / font-family / line-height（那是 t4 的）。
   把 ink 落在 .dn-reader 本身是关键：编辑态的 textarea 是 color:inherit，
   不这么做的话选「夜间深色」时纸面变黑而文字仍继承主题的深色字 → 黑底黑字。 */

.dn-reader .vp-read { color: var(--dn-reader-ink); background: transparent; }
/* 编辑态：让纸面透上来（textarea 本身已是 transparent） */
/* 编辑态（t10 的 contenteditable）：文字色跟随底色，背景保持透明以露出纸面。
   注意别给编辑区设 background —— 纸面由 ::before 画，设了会盖在上面。 */
.dn-reader .dn-edit-surface { background: transparent; color: var(--dn-reader-ink); }
.dn-reader .dn-edit-surface::selection { background: color-mix(in srgb, var(--dn-reader-accent) 30%, transparent); }
.dn-reader .vp-read .v-p,
.dn-reader .vp-read .v-list,
.dn-reader .vp-read li { color: var(--dn-reader-ink); }
.dn-reader .vp-read .v-h { color: var(--dn-reader-accent); }
.dn-reader .vp-read .v-h3,
.dn-reader .vp-read .v-h4 { color: var(--dn-reader-ink); }

.dn-reader .vp-read .v-quote { color: var(--dn-reader-muted); background: var(--dn-reader-soft); border-left-color: var(--dn-reader-accent); }

.dn-reader .vp-read .v-code { background: var(--dn-reader-soft); color: var(--dn-reader-ink); }
.dn-reader .vp-read .v-pre .v-code { background: none; }
.dn-reader .vp-read .v-hr { border-top-color: color-mix(in srgb, var(--dn-reader-ink) 22%, transparent); }
.dn-reader .vp-read .v-todo .v-todobox { border-color: color-mix(in srgb, var(--dn-reader-ink) 34%, transparent); color: var(--dn-reader-accent); }
.dn-reader .vp-read .v-todo[data-done="true"] .v-todotext { color: var(--dn-reader-muted); }
.dn-reader .vp-read .v-img { border-color: color-mix(in srgb, var(--dn-reader-ink) 18%, transparent); }

/* ══ [t4 · 排版字体] 消费端：让字体/字号/行距真正生效 ══════════════════════
   这一段是 t4 当初被限流打断时漏掉的：变量生成了却没人读，所以 UI 有控件
   但页面毫无变化。字体走 data-rf-font 属性 + 静态规则（注入面为零），
   字号走 --dn-reader-size（A-/A+ 直接改像素值），标题与代码用 em 相对父级，
   这样根字号一变整棵子树按比例联动，不需要维护多套 delta。 */

/* 字体：只认这 6 个 id，值全部写死在 CSS 里，用户数据永远不进 CSS 文本 */
.dn-reader[data-rf-font="yahei"] { --dn-reader-font: "Microsoft YaHei", "微软雅黑", sans-serif; }
.dn-reader[data-rf-font="noto"] { --dn-reader-font: "Noto Sans SC", "Microsoft YaHei", sans-serif; }
.dn-reader[data-rf-font="song"] { --dn-reader-font: SimSun, "宋体", serif; }
.dn-reader[data-rf-font="hei"] { --dn-reader-font: "黑体", SimHei, sans-serif; }
.dn-reader[data-rf-font="kai"] { --dn-reader-font: KaiTi, "楷体", serif; }
.dn-reader[data-rf-font="fang"] { --dn-reader-font: FangSong, "仿宋", serif; }

/* 根节点承接字体与行距，字号由子层按 em 派生 */

/* 阅读区与编辑区共用同一套字号。两者都必须显式写，
   因为 .vp-read 自己有 font-size: 15px，不覆盖就继承不到。 */
.dn-reader .vp-read,
.dn-reader .dn-edit-surface {
  font-family: inherit;
  font-size: var(--dn-reader-size, 14.5px);
  line-height: inherit;
}
/* 标题/代码用 em 相对父级：基准字号 14.5px 时的比例换算过来 */

.dn-reader .vp-read .v-h5, .dn-reader .vp-read .v-h6 { color: var(--dn-reader-muted); font-size: 0.97em; }
.dn-reader .vp-read .v-pre { background: var(--dn-reader-soft); color: var(--dn-reader-ink); font-size: 0.9em; }
.dn-reader .vp-read .v-code { font-size: 0.9em; }

/* ── 编辑态实时预览（2026-11-19 大王要求）────────────────────────────
   非当前行隐藏 md 符号但保留效果，当前行显示符号，删符号效果同步消失。
   结构：每行一个 span.md-line（含 data-kind / data-active），行间一个
   <br>（仅用于让 editorToText 数出换行，视觉上隐藏）。
   与阅读态 .vp-* 同一套观感，变量全部取自主题。 */

/* 行间 <br> 只服务「读成 \n」，不参与排版 */
.dn-edit-surface br,
.cb-editor-surface br,
.wbg-editor-surface br { display: none; }

.md-line {
  display: block;
  min-height: 1.85em;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* 符号层：非当前行藏起来 */
.md-mark { display: none; }
.md-line[data-active="true"] .md-mark { display: inline; }

/* 行内效果 */
.md-strong { font-weight: 700; color: var(--dsw-alias-label-primary); }
.md-em { font-style: italic; }
.md-code {
  background: var(--dsw-alias-bg-layer-2);
  border-radius: var(--dsw-radius-sm, 8px);
  padding: 0 4px;
  font-family: var(--dsw-font-mono, ui-monospace, 'Cascadia Mono', Consolas, monospace);
  font-size: 0.92em;
}

/* 多级标题（2026-11-26 Obsidian 式：H1–H6 阶梯字号 + 每级独立语义色，全走主题变量） */
[data-fold-hidden="true"] { display: none !important; }
.vp-read .v-h,
.cb-prose [class^="md-read-h"],
.wbg-prose [class^="md-read-h"],
.md-line[data-kind="h1"],
.md-line[data-kind="h2"],
.md-line[data-kind="h3"],
.md-line[data-kind="h4"],
.md-line[data-kind="h5"],
.md-line[data-kind="h6"] {
  position: relative;
  padding-left: 20px;
}
.vp-read .v-h,
.cb-prose [class^="md-read-h"],
.wbg-prose [class^="md-read-h"] {
  cursor: pointer;
}
.vp-read .v-h::before,
.cb-prose [class^="md-read-h"]::before,
.wbg-prose [class^="md-read-h"]::before,
.md-line[data-kind^="h"]::before {
  content: '▾';
  position: absolute;
  left: 2px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 12px;
  line-height: 1;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  opacity: 0.65;
  cursor: pointer;
  user-select: none;
  transition: opacity 0.14s ease, color 0.14s ease;
}
.vp-read .v-h:hover::before,
.cb-prose [class^="md-read-h"]:hover::before,
.wbg-prose [class^="md-read-h"]:hover::before,
.md-line[data-kind^="h"]:hover::before {
  opacity: 1;
  color: var(--dsw-alias-brand-primary);
}
.vp-read .v-h[data-folded="true"]::before,
.cb-prose [class^="md-read-h"][data-folded="true"]::before,
.wbg-prose [class^="md-read-h"][data-folded="true"]::before,
.md-line[data-kind^="h"][data-folded="true"]::before {
  content: '▸';
  opacity: 1;
  color: var(--dsw-alias-brand-primary);
}
.vpb-pill[data-active="true"] {
  color: var(--dsw-alias-brand-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 42%, var(--dsw-alias-border-l1));
}
.md-line[data-kind="h1"],
.md-line[data-kind="h2"],
.md-line[data-kind="h3"],
.md-line[data-kind="h4"],
.md-line[data-kind="h5"],
.md-line[data-kind="h6"] {
  line-height: 1.4;
  margin: 0.65em 0 0.3em;
}
.md-line[data-kind="h1"], .md-read-h1 { font-size: 1.72em; font-weight: 700; color: var(--dsw-alias-brand-primary); border-bottom: 1px solid var(--dsw-alias-border-l1); padding-bottom: 0.25em; }
.md-line[data-kind="h2"], .md-read-h2 { font-size: 1.44em; font-weight: 680; color: var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary)); }
.md-line[data-kind="h3"], .md-read-h3 { font-size: 1.24em; font-weight: 650; color: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary)); }
.md-line[data-kind="h4"], .md-read-h4 { font-size: 1.12em; font-weight: 620; color: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
.md-line[data-kind="h5"], .md-read-h5 { font-size: 1.04em; font-weight: 600; color: color-mix(in srgb, var(--dsw-alias-state-error-primary, var(--dsw-alias-brand-primary)) 82%, var(--dsw-alias-label-primary)); }
.md-line[data-kind="h6"], .md-read-h6 { font-size: 0.98em; font-weight: 600; color: color-mix(in srgb, var(--dsw-alias-brand-primary) 48%, var(--dsw-alias-label-secondary)); }
.dn-reader .vp-read .v-h1 { font-size: 1.66em; color: var(--dsw-alias-brand-primary); }
.dn-reader .vp-read .v-h2 { font-size: 1.38em; color: var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary)); }
.dn-reader .vp-read .v-h3 { font-size: 1.17em; color: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary)); }
.dn-reader .vp-read .v-h4 { font-size: 1.03em; color: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
.dn-reader .vp-read .v-h5 { color: color-mix(in srgb, var(--dsw-alias-state-error-primary, var(--dsw-alias-brand-primary)) 82%, var(--dsw-alias-label-primary)); }
.dn-reader .vp-read .v-h6 { color: color-mix(in srgb, var(--dsw-alias-brand-primary) 48%, var(--dsw-alias-label-secondary)); }
/* 编辑区右键菜单（2026-11-26：标题一排置顶 + 加粗紧跟其下，电子书只读区不显示） */
.md-ctxmenu { min-width: 236px; padding: 6px; }
.md-ctx-label { padding: 2px 6px 4px; font-size: 10px; font-weight: 600; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.md-ctx-hrow { display: flex; align-items: center; gap: 3px; padding: 0 2px 6px; }
.md-ctx-hbtn { flex: 1 1 0; min-width: 0; height: 24px; padding: 0 3px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background .12s ease, border-color .12s ease; }
.md-ctx-hbtn:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.md-ctx-hbtn[data-h="1"] { color: var(--dsw-alias-brand-primary); }
.md-ctx-hbtn[data-h="2"] { color: var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary)); }
.md-ctx-hbtn[data-h="3"] { color: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary)); }
.md-ctx-hbtn[data-h="4"] { color: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
.md-ctx-hbtn[data-h="5"] { color: color-mix(in srgb, var(--dsw-alias-state-error-primary, var(--dsw-alias-brand-primary)) 82%, var(--dsw-alias-label-primary)); }
.md-ctx-hbtn[data-h="6"] { color: color-mix(in srgb, var(--dsw-alias-brand-primary) 48%, var(--dsw-alias-label-secondary)); }
.md-ctx-hbtn[data-active="true"] { border-color: currentColor; background: var(--dsw-alias-bg-layer-2); }
.md-ctx-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.md-ctx-bold { font-weight: 650; color: var(--dsw-alias-label-primary); }
.md-ctx-tag { flex: none; padding: 1px 4px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); font-family: Consolas, monospace; font-size: 10px; font-weight: 500; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }

/* 引用：左竖条 + 浅底，与 .vp-read .v-quote 一致 */
.md-line[data-kind="quote"] {
  margin: 0.4em 0;
  padding: 0.25em 10px;
  border-left: 3px solid var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-2);
  border-radius: 0 8px 8px 0;
  color: var(--dsw-alias-label-secondary);
}

/* 列表 / 待办：非当前行用伪元素画标记，当前行显示原始符号后不再画，
   否则会出现「• - 内容」这种双标记。 */
.md-line[data-kind="ul"],
.md-line[data-kind="ol"],
.md-line[data-kind="todo"] { padding-left: 20px; position: relative; }
.md-line[data-kind="ul"]:not([data-active="true"])::before,
.md-line[data-kind="ol"]:not([data-active="true"])::before,
.md-line[data-kind="todo"]:not([data-active="true"])::before {
  position: absolute;
  left: 4px;
  top: 0;
  font-size: 0.9em;
  line-height: 1.85em;
  color: var(--dsw-alias-brand-primary);
}
.md-line[data-kind="ul"]:not([data-active="true"])::before { content: "•"; }
.md-line[data-kind="todo"]:not([data-active="true"])::before { content: "☐"; }
.md-line[data-kind="todo"][data-done="true"]:not([data-active="true"])::before { content: "☑"; }
.md-line[data-kind="ol"]:not([data-active="true"])::before { content: "·"; }
.md-line[data-side="true"] { color: var(--dsw-alias-label-secondary); }

/* 代码块：整行浅底（围栏那一行在非当前行被隐藏，看起来就像一块代码） */
.md-line[data-kind="pre"] {
  background: var(--dsw-alias-bg-layer-2);
  border-radius: var(--dsw-radius-sm, 8px);
  padding: 0 8px;
  font-family: var(--dsw-font-mono, ui-monospace, 'Cascadia Mono', Consolas, monospace);
  font-size: 0.92em;
}

/* 分隔线：非当前行直接画成一条线 */
.md-line[data-kind="hr"]:not([data-active="true"]) {
  border-top: 1px solid var(--dsw-alias-border-l1);
  color: transparent;
  line-height: 1.85em;
}
.md-line[data-kind="hr"]:not([data-active="true"]) .md-mark { display: none; }

/* 图片行（2026-11-24 粘贴图片）：非当前行只显示缩略图，当前行显示 ![]() 语法便于改路径。
   语法层放在 .md-mark 里，隐藏后 textContent 仍保留 → editorToText 与 draft 永远一致。 */
.md-line[data-kind="img"] .md-mark { display: none; }
.md-line[data-kind="img"][data-active="true"] .md-mark { display: inline; }
.md-line[data-kind="img"] .md-img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 4px 0;
  border-radius: 8px;
}
.md-line[data-kind="img"][data-active="true"] .md-img { display: none; }

/* 阅读面板本体：撑满并留出圆角，滚动条在 .vp-read 上（原有行为不变） */
.dn-reader {
  --dn-reader-surface: color-mix(in srgb, var(--dn-reader-tint) var(--dn-reader-tint-ratio), var(--dn-reader-paper));
  --dn-reader-muted: color-mix(in srgb, var(--dn-reader-ink) 75%, var(--dn-reader-surface));
  isolation: isolate;
  color: var(--dn-reader-ink);
  font-family: var(--dn-reader-font, inherit);
  line-height: var(--dn-reader-line, 1.85);
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 8px;
}
/*
 * 内层 .dn-reader（素材库正文那层）不再画纸面：
 * 纸面已由外层 .vp-doccol.dn-reader 提供（2026-11-18）。
 * 双层 ::before 会叠加出偏色，且 z-index 容易打架。
 */
.dn-reader .dn-reader::before { display: none; }
.dn-reader .dn-reader { border-radius: 0; }

/* ── 工具栏控件 ────────────────────────────────────────────────────────────
   工具栏自身也带一点磨砂，但同样遵守「只挂 ::before，不挂元素本身」。 */
.rt-bgselect {
  position: relative; isolation: isolate;
  max-width: 116px; height: 26px; padding: 0 4px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 12px; cursor: pointer; outline: none;
}
.rt-bgselect:hover { border-color: var(--dsw-alias-brand-primary); }
.rt-bgselect:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

/* 尊重系统「减少动态效果」：不做模糊过渡 */
@media (prefers-reduced-motion: reduce) {
  .dn-reader::before { transition: none; }
}

/* ══ [t10 · 编辑态 contenteditable] 请勿跨区修改 ══
   类名前缀 .dn-edit-*，见 t3 契约 §3.2。
   底色/磨砂一律复用 t7 的 .dn-reader 作用域 —— 编辑态容器就活在 t7 那个
   包住整个三元的 .dn-reader 里面，所以这里
     ① 绝不再套一层 .dn-reader（会让 ::before 磨砂画两遍、isolation 叠两层）
     ② 绝不再声明背景、font-size / font-family（那些归 t7 / t4，我不碰）
   只声明编辑面自身的排版与光标，颜色用 inherit 吃到 --dn-reader-ink。 */
.dn-edit { flex: 1; min-height: 0; display: flex; flex-direction: column; }
/* pre-wrap 是关键：md 的真实 \n 直接靠它渲染成换行，
   DOM 里始终只有文本节点，不产生 <div>/<span>，从而保证
   dom → md 是纯文本逆转（契约 §4.3 底线 3）。 */
.dn-edit-surface {
  flex: 1; min-height: 0; width: 100%;
  box-sizing: border-box;
  outline: none;
  background: transparent;
  color: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow-y: auto;
  padding-right: 24px;
  caret-color: var(--dsw-alias-brand-primary, currentColor);
}
.dn-edit-surface:focus-visible { outline: none; }
/* 继承阅读区排版：字号/行高/字体跟着 .dn-reader 的同一套变量走，
   切换「阅读/编辑」时观感连续。--dn-reader-* 由 t4/t7 提供，这里只读。 */
.dn-edit-surface { font-family: inherit; font-size: inherit; line-height: inherit; }

/* ══ [t8 · 章节导航] 已整合至 .vp-toc ══ */

/* ══ [全文搜索] 正文栏查找条 + 命中高亮 ════════════════════════════════════ */
.df-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  margin: 0 0 6px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.28));
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.1));
}
.df-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 13px;
  padding: 2px 0;
}
.df-input::placeholder { color: var(--dsw-alias-label-tertiary, rgba(128, 128, 128, 0.7)); }
.df-count {
  flex: 0 0 auto;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, inherit);
  white-space: nowrap;
  min-width: 42px;
  text-align: right;
}
.df-navbtn, .df-close {
  flex: 0 0 auto;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.28));
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-secondary, inherit);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  padding: 2px 6px;
  border-radius: 6px;
  cursor: pointer;
}
.df-navbtn:hover:not(:disabled), .df-close:hover { color: var(--dsw-alias-label-primary, inherit); }
.df-navbtn:disabled { opacity: .4; cursor: default; }
.df-close { border-color: transparent; background: none; font-size: 15px; padding: 2px 6px; }

/* 命中高亮：用主题色推导，深浅主题都醒目且不刺眼 */
mark.df-hit {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4c8dff) 28%, transparent);
  color: inherit;
  border-radius: 4px;
  padding: 0 2px;
}
mark.df-hit[data-active="true"] {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4c8dff) 55%, transparent);
  outline: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4c8dff) 70%, transparent);
}

/* ══ [章节导航] 目录页可点击的章节项 ═══════════════════════════════════════
   目录页逐行渲染后，能对上真实章节的行加 .v-toc-link。
   视觉上用主题色 + 虚线下划线，明确「这是可以点的」，
   同时保留 .v-p 的基础排版，所以看起来仍是正文的一部分。 */
.v-toc-link {
  color: var(--dn-reader-accent, var(--dsw-alias-brand-primary, inherit));
  cursor: pointer;
  text-decoration: underline;
  text-decoration-style: dotted;
  text-underline-offset: 3px;
  border-radius: 4px;
  padding: 2px 2px;
  margin-left: -2px;
}
.v-toc-link:hover {
  background: color-mix(in srgb, var(--dn-reader-accent, var(--dsw-alias-brand-primary)) 14%, transparent);
  text-decoration-style: solid;
}
.v-toc-link:focus-visible {
  outline: 2px solid var(--dn-reader-accent, var(--dsw-alias-brand-primary));
  outline-offset: 1px;
}
.v-toc-plain { color: var(--dn-reader-muted, inherit); }

/* ══════════════════════════════════════════════════════════════════════════
   v0.3 布局改版
   三层结构：顶层栏(整库) / 文档工具条(当前文件) / 树面板(文件操作)
   右侧新增可收起的大纲轨。
   ══════════════════════════════════════════════════════════════════════════ */

/* ── 顶层栏 ─────────────────────────────────────────────────────────────── */
.vp-topbar {
  display: flex; align-items: center; gap: 8px;
  padding: 0 12px; height: 44px; flex: 0 0 auto;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
/* 品牌标记：去掉蓝紫渐变 + 纯白字（最"土"的一处），
   按 shadcn 原则「主色只用一个」—— 只用 --dsw-alias-brand-primary 平涂。 */
.vp-brandmark {
  width: 20px; height: 20px; border-radius: 4px; flex: 0 0 auto;
  display: flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 700;
  color: var(--dsw-alias-bg-base);
  background: var(--dsw-alias-brand-primary);
}
.vp-brandname { font-size: 13px; font-weight: 600; flex: 0 0 auto; }
.vp-tbsep {
  width: 1px; height: 15px; flex: 0 0 auto;
  background: var(--dsw-alias-border-l1);
}
.vp-crumbs {
  font-size: 12px; color: var(--dsw-alias-label-tertiary);
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.vp-crumbroot { font-family: 'Consolas', monospace; font-size: 11px; opacity: .8; }
.vp-crumbpath { color: var(--dsw-alias-label-primary); }
.vp-crumbhint { opacity: .75; }

/* ── 树面板操作条 ───────────────────────────────────────────────────────── */
/* .vp-treeops 已删：操作条整块移除（加号挪到左下角，其余进右键菜单）。 */
/* .vp-newmenu 已删：加号容器改成 .vp-newfloat（absolute 定位到左下角）。 */
/* 新建：浮动加号容器，贴在左栏左下角（2026-11-18 大王要求「加号放下面」） */
/* 新建加号：已挪进「文件」标题行（2026-11-18 大王要求） */
.vp-newinline { position: relative; flex: 0 0 auto; display: flex; align-items: center; margin-left: -2px; }
/* 圆形加号按钮：与文案台 .cb-newdraft / 写作台 .wbg-newproj 视觉统一（2026-11-18） */
/* 2026-11-18 大王要求：去边框、去底色，就是一个贴着标题的加号符号。
   只在 hover / 展开时才显出圆底和边框，平时与文字同层。 */
.vp-newbtn-round {
  display: grid; place-items: center;
  width: 20px; height: 20px; padding: 0; border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font: inherit; font-size: 15px; line-height: 1;
  cursor: pointer;
  transition: background .12s ease, color .12s ease;
}
.vp-newbtn-round:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.vp-newbtn-round[data-open="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }
/*
 * 新建下拉菜单（2026-11-18 改 fixed）：
 *
 * 原来用 absolute，会被祖先的 overflow 裁掉、被祖先的层叠上下文困住 ——
 * 素材库的下拉就被树面板裁、被阅读栏挡（大王截图指出两次）。
 * 改 fixed 后只受视口约束，坐标由 dropPositionOf() 算并夹在视口内，
 * z-index 200 与右键菜单同级，任何面板都盖不住它。
 * 位置用 inline style 给，这里不管 left/top。
 */
.vp-newdrop {
  position: fixed; z-index: 200;
  padding: 4px; border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-overlay));
  border: 1px solid var(--dsw-alias-border-l2);
  box-shadow: 0 10px 30px rgba(0, 0, 0, .45);
}
/* 向上展开的菜单：加号在左下角，往下开会跑出窗口（2026-11-18） */
.vp-newdrop-up { top: auto; bottom: calc(100% + 6px); }

.vp-newdrop-item {
  display: flex; align-items: center; gap: 6px; width: 100%;
  padding: 6px 8px; border: 0; border-radius: 4px;
  background: none; color: inherit; font: inherit; font-size: 12px;
  cursor: pointer; text-align: left;
}
.vp-newdrop-item:hover { background: var(--dsw-alias-bg-layer-2); }
.vp-newdrop-ic { width: 16px; flex: none; display: inline-flex; align-items: center; justify-content: center; opacity: .75; }
.vp-newdrop-t { flex: 1; }
.vp-opbtn {
  height: 24px; padding: 0 6px; border: 0; border-radius: 4px;
  background: none; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11px; cursor: pointer; white-space: nowrap;
}
.vp-opbtn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.vp-opbtn:disabled { opacity: .32; cursor: default; }
.vp-opbtn:disabled:hover { background: none; color: var(--dsw-alias-label-secondary); }
/* .vp-opbtn-icon 已删：只有原来的 ↑ ↓ 按钮用它，按钮移除了。 */

/* ── 文档列：工具条 + 正文 ──────────────────────────────────────────────── */
/*
 * 容器查询的宿主。
 *
 * ⚠️ 为什么用 @container 而不是 @media：
 *   决定「够不够宽」的是**文档列自己**的宽度，不是窗口宽度。
 *   左边文件树可以拖宽（160–620px），右边大纲轨可收起（204 ↔ 40px）。
 *   同样 1200px 的窗口，树拖到 620 时文档列只剩 340px —— 用窗口宽度判断会误判。
 *
 * ⚠️ 为什么不用 JS 监听 resize：
 *   JS 量宽度要在 layout 之后，改 data 属性再触发重渲染，中间有一帧跳变；
 *   容器查询是渲染时同步算的，没有闪烁，也不用额外的 effect。
 */

.vp-docbar {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 12px;
  /*
   * ★ 高度改成 min-height + auto：
   *   下面用了 flex-wrap，换行后必须能长高，否则第二行会被压扁重叠。
   */
  min-height: 42px; height: auto; flex: 0 0 auto;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  /*
   * ★ 放不下就换行，绝不让内容跑到容器外面。
   * 比「藏控件」更可靠 —— 藏控件要靠一堆阈值去猜，
   * 而换行是浏览器按真实宽度算的。
   */
  flex-wrap: wrap;
  align-content: center;
  row-gap: 4px;
  /*
   * ⚠️ 不加 overflow: hidden。
   * 上一版 Aa 方案加过，把绝对定位的弹层裁掉了（点 Aa 无反应、字体改不了）。
   */
}
/*
 * vp-keep：按钮类，不收缩。可点区域压扁比省略几个字更难用。
 * vp-shrink：可收缩可省略，只有「文件信息」用 —— 少几个字不影响任何操作。
 */
.vp-keep { flex: 0 0 auto; }
.vp-shrink { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/*
 * spacer 负责把右侧按钮推到行尾。
 * flex-basis:0 + min-width:0 让它在换行布局里既不占宽度又能撑开剩余空间；
 * 若写成 flex:1 1 auto 会在换行时把整行占满，导致按钮提前掉下一行。
 */
.dn-spacer { flex: 1 1 0; min-width: 0; }

/*
 * ══ 按宽度依次让步（配合上面的 flex-wrap）══════════════════════════════
 *
 * 为什么用 @container 而不是 @media：
 *   决定「够不够宽」的是**文档列自己**的宽度。
 *   左边文件树可拖宽（160–620px），右边大纲轨可收起（204 ↔ 40px）。
 *   同样 1200px 的窗口，树拖到 620 时文档列只剩 340px ——
 *   用窗口宽度判断会误判。
 *
 * 让步顺序（按「去掉了最不心疼」排）：
 *   ① 文件信息省略号    —— 正文里也能看到，纯冗余
 *   ② 下拉框收窄        —— 仍能选，只是显示短些
 *   ③ 藏「已保存」      —— 保存中/失败仍显示红字，那才是要看见的
 *   之后仍不够就自动换行（不藏任何按钮）。
 *
 * 任何宽度都不藏：阅读/编辑（在标题行）、字号 A- A+、字体、底色、标注、保存、删除。
 */
@container doccol (max-width: 660px) {
  .vp-fileinfo { max-width: 150px; }
  .vp-docbar { gap: 6px; padding: 6px 12px; }
}
@container doccol (max-width: 560px) {
  .vp-rsetselect { max-width: 92px; }
  .vp-rsetselect-narrow { max-width: 56px; }
  .vp-fileinfo { max-width: 110px; }
  .vp-docbar { gap: 6px; padding: 6px 12px; }
}
@container doccol (max-width: 480px) {
  .vp-savestate[data-state="saved"] { display: none; }
  .vp-fileinfo { max-width: 84px; }
  .vp-docbar { gap: 4px; padding: 6px 8px; }
}
@container doccol (max-width: 380px) {
  .vp-fileinfo { display: none; }
  .vp-docbar { gap: 4px; padding: 4px 8px; }
}
.vp-fileinfo {
  font-size: 11px; color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.vp-fileinfo-empty { opacity: .7; }
.vp-rset {
  display: flex; align-items: center; gap: 2px; padding: 2px;
  border-radius: 6px; background: var(--dsw-alias-bg-layer-2); flex: 0 0 auto;
}
.vp-rsetbtn {
  width: 24px; height: 22px; border: 0; border-radius: 4px;
  background: none; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 11px; cursor: pointer;
}
.vp-rsetbtn:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.vp-rsetbtn:disabled { opacity: .35; cursor: default; }
.vp-rsetval {
  min-width: 34px; text-align: center; font-size: 11px;
  color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums;
}
.vp-rsetselect {
  height: 24px; padding: 0 6px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px;
  cursor: pointer; max-width: 108px;
}
.vp-rsetselect-narrow { max-width: 62px; }
.vp-docbtn { font-size: 12px; white-space: nowrap; }
.vp-docbtn[data-on="true"] {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-brand-primary);
}
.vp-savestate[data-state="saved"] { opacity: .55; }

/* ── 大纲轨 ─────────────────────────────────────────────────────────────── */

.vp-toc-collapse {
  width: 20px; height: 20px; border: 0; border-radius: 4px;
  background: none; color: var(--dsw-alias-label-tertiary);
  font-size: 12px; cursor: pointer;
}
.vp-toc-collapse:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.vp-toc-list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 6px 8px; }
.vp-toc-list::-webkit-scrollbar { width: 6px; }
.vp-toc-list::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2); border-radius: 4px; }
.vp-toc-item {
  display: block; width: 100%; padding: 4px 8px;
  border: 0; border-left: 2px solid transparent; border-radius: 0 4px 4px 0;
  background: none; color: var(--dsw-alias-label-tertiary);
  font: inherit; font-size: 11px; line-height: 1.5; text-align: left;
  cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.vp-toc-item:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.vp-toc-item[data-active="true"] {
  color: var(--dsw-alias-brand-primary);
  border-left-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent);
}
.vp-toc-item[data-level="1"] { font-weight: 600; }
.vp-toc-empty {
  padding: 12px 8px; font-size: 11px; line-height: 1.7;
  color: var(--dsw-alias-label-tertiary); opacity: .75;
}
/*
 * 目录脚注 = 「N / M + 进度条」。
 * 高度必须和阅读区的 .vp-docfoot 一致（38px），且同样用 border-top 当分隔线 ——
 * 这样两栏的横线落在同一 y，大王要的「最底下这条线做齐平」才成立。
 * 用 flex 居中而不是上下 padding，是为了在 38px 里把两行内容摆正。
 */
.vp-toc-foot {
  flex: 0 0 auto; height: 38px; box-sizing: border-box; padding: 0 12px;
  display: flex; flex-direction: column; justify-content: center;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 10px; color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.vp-toc-progress {
  height: 3px; border-radius: 4px; margin-top: 4px;
  background: var(--dsw-alias-bg-layer-2); overflow: hidden;
}
.vp-toc-progress i {
  display: block; height: 100%; border-radius: 4px;
  background: var(--dsw-alias-brand-primary); transition: width .2s ease;
}
/* 收起后的窄条 */
.vp-tocrail {
  flex: 0 0 40px; width: 40px;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 12px 0; border: 0; border-left: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
.vp-tocrail:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.vp-tocrail-txt { writing-mode: vertical-rl; font-size: 10px; letter-spacing: .14em; }
.vp-tocrail-ic { font-size: 12px; opacity: .6; }

/* ── 空状态 ─────────────────────────────────────────────────────────────── */
.vp-empty {
  flex: 1; min-height: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; padding: 0 40px; text-align: center;
  overflow-y: auto;
}
.vp-empty-icon {
  width: 52px; height: 52px; border-radius: 8px; margin-bottom: 16px;
  display: flex; align-items: center; justify-content: center; font-size: 22px;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1); opacity: .6;
}
.vp-empty-title { font-size: 15px; font-weight: 600; margin: 0 0 6px; color: var(--dsw-alias-label-primary); }
.vp-empty-sub { font-size: 12px; color: var(--dsw-alias-label-tertiary); line-height: 1.7; margin-bottom: 24px; }
.vp-empty-quick { display: flex; gap: 8px; margin-bottom: 24px; flex-wrap: wrap; justify-content: center; }
.vp-qcard {
  display: flex; flex-direction: column; align-items: center; gap: 6px;
  width: 92px; padding: 12px 8px; border-radius: 6px; cursor: pointer;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  color: inherit; font: inherit;
  transition: border-color .12s, background .12s;
}
.vp-qcard:hover { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.vp-qcard-ic { font-size: 15px; opacity: .75; }
.vp-qcard-t { font-size: 11px; color: var(--dsw-alias-label-secondary); }

.vp-recent { width: 100%; max-width: 430px; text-align: left; }
.vp-recent-head {
  display: flex; align-items: center; gap: 6px; padding: 0 4px 8px;
  font-size: 10px; letter-spacing: .07em; color: var(--dsw-alias-label-tertiary);
}
.vp-recent-line { flex: 1; height: 1px; background: var(--dsw-alias-border-l1); }
.vp-recent-item {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 8px 8px; border: 0; border-radius: 6px;
  background: none; color: inherit; font: inherit; font-size: 12px;
  cursor: pointer; text-align: left;
}
.vp-recent-item:hover { background: var(--dsw-alias-bg-layer-1); }
.vp-recent-ic { flex: 0 0 14px; text-align: center; font-size: 11px; opacity: .85; }
.vp-recent-name {
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--dsw-alias-label-primary);
}
.vp-recent-path {
  flex: 0 0 auto; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 10px; color: var(--dsw-alias-label-tertiary); font-family: 'Consolas', monospace;
}
.vp-recent-time {
  flex: 0 0 auto; min-width: 52px; text-align: right;
  font-size: 10px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums;
}
/* .vp-empty-root / .vp-empty-root-k 已删：
   空状态底部那行库根路径不显示了（顶栏工作区选择器已有），
   留着就是没有元素的死样式。 */

/* ── 文案台（三栏占位排版）─────────────────────────────────────────────── */
/* ══ 文案台接真实数据（2026-11-17）═══════════════════════════════════════ */
/* 搜索框从「假 div」变成真 input */
/* 文案台 / 写作台 左栏标题行（2026-11-18）：与素材库 .vp-treehead 同构
   大王要求「新建按钮做到文件旁边」，三个板块统一。 */
/* 树操作输入条（2026-11-18）：不用 window.prompt（Electron 没有） */
.cb-prompt-bar { position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 30; display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); box-shadow: 0 8px 24px rgba(0, 0, 0, .28); }
.cb-prompt-k { flex: none; font-size: 11px; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
.cb-prompt-input { flex: 1; min-width: 0; height: 24px; padding: 0 6px; border-radius: 4px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; }
.cb-prompt-input:focus { border-color: var(--dsw-alias-brand-primary); }
.cb-prompt-go, .cb-prompt-x { flex: none; height: 24px; padding: 0 8px; border-radius: 4px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; cursor: pointer; }
.cb-prompt-go { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }

.cb-head, .wbg-head { display: flex; align-items: center; gap: 6px; padding: 2px 12px 6px; margin-bottom: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1);
  /* 下拉要浮在下面列表之上（2026-11-18） */ position: relative; z-index: 20; }
/* 2026-11-18：同上，标题按内容宽度，加号贴字 */
.cb-head-title, .wbg-head-title { flex: 0 1 auto; min-width: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 文案台：紧跟加号的那个按钮顶到行尾（写作台后面没有按钮，不命中） */
.cb-head-title + .vp-newinline + .vp-treehead-btn { margin-left: auto; }
/* 文案区标题行（2026-11-24 大王改定）：收起按钮 + 「稿件」+ 两个露出式新建按钮，
   末尾的「全部展开/收起」推到行尾。素材区/写作区仍走原来的加号下拉，不受影响。 */
.cb-head-tail { margin-left: auto; }
.cb-fold {
  flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center;
  width: 20px; height: 20px; padding: 0; margin-left: -4px;
  border: 0; border-radius: 4px; background: transparent;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  cursor: pointer; transition: background .12s ease, color .12s ease;
}
.cb-fold:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.cb-fold:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.cb-newbtn {
  flex: 0 0 auto; display: inline-flex; align-items: center; gap: 3px;
  height: 20px; padding: 0 7px; border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px; background: transparent;
  color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px;
  line-height: 1; white-space: nowrap; cursor: pointer;
  transition: background .12s ease, color .12s ease, border-color .12s ease;
}
.cb-newbtn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l1); }
.cb-newbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
/* 素材库左栏收起态（2026-11-24 大王要求）：宽度由内联 style 压到 30px，这里把内边距与滚动条去掉，让竖排按钮铺满 */

/* 收起状态的左栏：整条只剩 30px 窄栏，一个按钮点回来（2026-11-24 大王要求） */
/* 两条 .cb-list 规则同特异性、而 .cb-list 排在文件更后面，所以这里必须用复合选择器 .cb-list.cb-list-fold 提特异性，否则宽度压不过 240px */
.cb-list.cb-list-fold { width: 30px; padding: 0; align-items: stretch; border-right: 1px solid var(--dsw-alias-border-l1); }
.cb-list-rail {
  flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; gap: 10px;
  padding: 12px 0; border: 0; background: transparent;
  color: var(--dsw-alias-label-secondary); cursor: pointer;
  transition: background .12s ease, color .12s ease;
}
.cb-list-rail:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.cb-list-rail:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.cb-list-rail-t { writing-mode: vertical-rl; text-orientation: upright; font-size: 11px; letter-spacing: 1px; white-space: nowrap; }
/* 写作台只有一个加号，其余留白；加号自己贴住标题 */

.cb-search-field { flex: 1; min-width: 0; border: 0; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; padding: 0; }
.cb-search-field::placeholder { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-list-hint { padding: 16px 8px; font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); text-align: center; }
.cb-list-empty { padding: 24px 12px; text-align: center; }
.cb-list-empty-t { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.cb-list-empty-s { margin-top: 6px; font-size: 11px; line-height: 1.65; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }

/* 列表项的小字一行放不下时省略，别把左边的图标挤歪 */

/* 中栏空状态 */
.cb-empty { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 40px 24px; text-align: center; }
.cb-recent { margin-top: 20px; }
.cb-empty-icon { font-size: 22px; line-height: 1; opacity: .5; }
.cb-empty-title { margin: 0; font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }

.cb-empty-btn { margin-top: 4px; height: 28px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; }
.cb-empty-btn:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }

/* 标题行里把「阅读/编辑」推到右边 */
/* 只读标记：外形照旧的阅读/编辑按钮（描边胶囊），内容换成锁 + 「只读」 */
.vp-readonly {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 3px 9px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  user-select: none;
}
.cb-dn-spacer { flex: 1 1 auto; min-width: 8px; }

/* 编辑态：与素材库同一套（真实 \n 靠 pre-wrap，绝不产生富文本节点） */
.cb-edit-wrap { flex: 1; min-height: 0; display: flex; padding: 8px 0 24px; }
.cb-editor-surface {
  flex: 1; min-height: 0; overflow-y: auto; outline: none;
  white-space: pre-wrap; word-break: break-word;
  /* 首行对齐：本身无额外左内边距，靠 .cb-doc 的 padding 定位（照素材库）*/ font-size: 15px; line-height: 1.95; color: var(--dsw-alias-label-primary); caret-color: var(--dsw-alias-label-primary); }
.cb-editor-surface:empty::before { content: attr(data-placeholder); color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }

/* 底部错误与保存状态 */
.cb-foot-err { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-state-error-primary); }

/* 新建稿件：左栏底部的小圆按钮，浮在列表上方 */
.cb-newdraft { position: absolute; left: 202px; bottom: 16px; z-index: 5; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 15px; line-height: 1; cursor: pointer; box-shadow: 0 2px 8px rgba(0, 0, 0, .18); }
.cb-newdraft:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }

/* 轻提示（已保存 / 已复制 / 已发送） */
.cb-toast { position: absolute; left: 50%; bottom: 56px; transform: translateX(-50%); z-index: 70; max-width: 70%; padding: 6px 12px; border-radius: 8px; background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 8px 24px rgba(0, 0, 0, .3); pointer-events: none; }

/* 工具条按钮在禁用态（阅读模式）依然是灰的，但不该看着像坏了 */
.cb-tb:disabled { opacity: .45; cursor: default; }
/* AI 请求进行中的提示文字（放在工具条末尾，不撑宽按钮） */
.cb-ai-busy, .wbg-ai-busy { flex: 0 0 auto; padding: 0 8px; font-size: 11px; color: var(--dsw-alias-brand-primary); white-space: nowrap; }
.cb-tb:disabled:hover { background: none; color: var(--dsw-alias-label-secondary); }
/* 工具条里有图标 + 文字的按钮（改写）：间距比纯文字按钮稍宽一点 */
.cb-tb[data-with-icon="true"] { gap: 4px; }

.cb-root { flex-direction: row; }
.cb-ic { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.cb-ic-sm { width: 13px; height: 13px; }
.cb-list { position: relative; width: 240px; flex: none; min-height: 0; display: flex; flex-direction: column; overflow: visible; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1)); }
.cb-search { margin: 12px 12px 4px; height: 30px; flex: none; display: flex; align-items: center; gap: 6px; padding: 0 8px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); font-size: 12px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-list-item {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  font-size: 12px;
  line-height: 1.35;
  color: var(--dsw-alias-label-secondary);
}
.cb-list-item:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.cb-list-item[data-active="true"] { background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 2px rgba(0, 0, 0, .05); }

.cb-list-t { flex: 1; min-width: 0; }
.cb-list-t b { display: block; font-weight: 500; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cb-list-item[data-active="true"] .cb-list-t b { font-weight: 600; }
.cb-list-t small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.cb-doc { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--dsw-alias-bg-base); /* 边距统一由容器给（照素材库 .vp-doc 的做法，2026-11-18） */ padding: 12px 24px 16px;
  /* 兜底：子元素不许伸出中栏（下拉菜单已改 fixed，不受此裁剪影响） */ overflow: hidden; }
/* 标题栏做成带边框的卡片（2026-11-23 大王要求）：
   描边 + 圆角 + 浅底色，标题与「只读」标记都装进去，和下面的正文分开。
   注意只给文案区（.cb-doc-head）；写作区仍是通栏标题。 */
/* 文案区 / 写作区文档标题美化（2026-11-26 方案 3C：无框 23px 大标题 + 左侧板块色标） */
.cb-doc-head, .wbg-doc-head { flex: none; box-sizing: border-box; display: flex; align-items: center; gap: 10px; margin: 0 auto 4px; padding: 8px 0 6px; border: 0; border-radius: 0; background: transparent; }
.cb-doc-head .cb-doc-title, .wbg-doc-head .wbg-doc-title { flex: 1 1 auto; min-width: 0; }
.cb-doc-head .cb-doc-title-input, .wbg-doc-head .wbg-doc-title-input { flex: 1 1 auto; width: auto; min-width: 0; margin: 0; }
.cb-doc-head .cb-doc-meta, .wbg-doc-head .wbg-doc-meta { flex: 0 0 auto; justify-content: flex-end; }
.cb-doc-title-input, .wbg-doc-title-input { display: block; width: 100%; box-sizing: border-box; padding: 2px 6px 4px; border: 0; border-bottom: 2px solid var(--dsw-alias-brand-primary); border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 60%, transparent); color: var(--dsw-alias-label-primary); font: inherit; font-size: 23px; font-weight: 700; line-height: 1.35; letter-spacing: -.01em; outline: none; }
.cb-doc-title, .wbg-doc-title { position: relative; display: flex; align-items: center; gap: 10px; margin: 0; font-size: 23px; font-weight: 700; line-height: 1.35; letter-spacing: -.01em; color: var(--dsw-alias-label-primary); transition: color .12s ease; }
.cb-doc-title::before, .wbg-doc-title::before { content: ""; flex: none; width: 4px; height: 22px; border-radius: 4px; }
.cb-doc-title::before { background: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary)); }

.cb-doc-title[data-renamable="true"], .wbg-doc-title[data-renamable="true"] { cursor: text; }
.cb-doc-title[data-renamable="true"]:hover, .wbg-doc-title[data-renamable="true"]:hover { color: var(--dsw-alias-brand-primary); }
.cb-doc-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; /* 元信息要读，用 secondary */ color: var(--dsw-alias-label-secondary); }
.cb-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 8px; font-size: 11px; font-weight: 500; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.cb-pill-grey { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.cb-dot { width: 2px; height: 2px; border-radius: 50%; background: var(--dsw-alias-label-dimmed, var(--dsw-alias-border-l2)); }
.cb-toolbar { display: flex; align-items: center; gap: 2px; width: fit-content; margin: 12px 0 0; padding: 4px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); white-space: nowrap; }
.cb-tb { height: 26px; min-width: 26px; padding: 0 8px; border: 0; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; background: none; font: inherit; font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; cursor: pointer; }

.cb-tb:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.cb-tb[data-on="true"] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: 0 1px 2px rgba(0, 0, 0, .06); }
.cb-tb-sep { width: 1px; height: 14px; margin: 0 4px; background: var(--dsw-alias-border-l2); }
.cb-prose { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 0 24px; font-size: 15px; line-height: 1.95; color: var(--dsw-alias-label-primary); }
/*
 * 文案台/写作台的整体纸面（2026-11-18 v3 修正）：
 *
 * .dn-reader 挂在**整个中栏容器**上（.cb-doc / .wbg-doc），
 * 不是只挂正文 —— 素材库就是这么做的（.dn-reader 包住整个三元）。
 * 只挂正文时，标题行和阅读栏会露出 .cb-doc 的 bg-base，
 * 而正文是纸面 bg-layer-1；暗色主题下这两者深浅不同，看着就是两块。
 */
.dn-reader.cb-doc, .dn-reader.wbg-doc {
  border-radius: 0;            /* 中栏不要圆角（.dn-reader 默认 8px） */
  background: transparent;     /* 纸面由 .dn-reader::before 画 */
  color: var(--dn-reader-ink);
}
/* 正文（含单模式编辑面）：用变量跟着阅读栏走，背景透明露出父级纸面 */
.dn-reader .cb-prose, .dn-reader .wbg-prose,
.dn-reader .cb-editor-surface, .dn-reader .wbg-editor-surface {
  font-family: inherit;        /* 继承 .dn-reader 的 --dn-reader-font */
  font-size: var(--dn-reader-size, 14.5px);
  line-height: var(--dn-reader-line, 1.85);
  color: var(--dn-reader-ink);
  background: transparent;
}

.cb-prose p { margin: 0 0 16px; }
.cb-prose h2 { margin: 24px 0 8px; font-size: 15px; font-weight: 650; line-height: 1.5; }
.cb-prose .cb-quote { padding-left: 12px; border-left: 2px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }

.cb-doc-foot b { font-weight: 600; color: var(--dsw-alias-label-secondary); }
/* 右对齐组可收缩（2026-11-18）：窄窗口时优先保留「已保存」，不撑破容器 */
.cb-foot-right { margin-left: auto; flex: none; display: flex; align-items: center; gap: 6px; white-space: nowrap; }
/* 左侧统计（字数/段落）可被裁，它是次要信息 */
/* 左侧统计可压缩：窄时先截断它，保住「已保存」（2026-11-18） */
.cb-doc-foot > span { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 兜底：任何情况下页脚内容不得伸出容器（否则会压到助手栏下面） */
.cb-doc-foot {
  flex: none;
  height: 38px;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0;
  min-width: 0;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  overflow: hidden;
}
.cb-foot-right .cb-ic { color: var(--dsw-alias-state-success-primary); }
.cb-aside {
  width: 268px; flex: none; min-height: 0;
  display: flex; flex-direction: column; gap: 12px; padding: 12px;
  border-left: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  box-sizing: border-box;
  transition: width .16s ease;
}
/*
 * 收起按钮 / 收起后的窄条（2026-11-18 大王要求：写作助手能收起到侧边）。
 * 收起后正文区拿回 268px，「已保存」也不会再被压到。
 */
/*
 * 收起侧边栏按钮（2026-11-24 大王要求：照素材区左栏那颗做）。
 * 外观全部来自 .cb-fold（20×20、透明底、panelLeft 图标、贴行尾），
 * 这里只补一条「推到行最右侧」——标题字后面可能还跟着状态胶囊。
 */
.cb-aside-fold { margin-left: auto; }
/* 章节那一行的收起按钮（2026-11-24 大王 m17329）：紧跟在计数后面、行尾。 */
/* 收起按钮在目录行最左（2026-11-25 大王要求：靠近阅读区那一侧）。 */
.cb-outline-fold { flex: none; margin-right: 1px; }
.cb-outline-fold:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.cb-aside-fold:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); }
.cb-aside-fold:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }

.cb-aside-rail {
  flex: none; width: 30px; min-height: 0;
  display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
  gap: 10px; padding: 12px 0;
  border: 0; border-left: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-secondary); cursor: pointer;
  transition: background .12s, color .12s;
  box-sizing: border-box;
}
.cb-aside-rail:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.cb-aside-rail:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
/* 竖排标题（写作业竖排，长度可控） */
.cb-aside-rail-t {
  writing-mode: vertical-rl; text-orientation: upright;
  font-size: 11px; letter-spacing: 1px; white-space: nowrap;
}
/*
 * 助手标题行（2026-11-18 美化）：
 * 图标套一个品牌色圆角底座，标题与状态之间的层次更清楚。
 */
.cb-aside-h {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.cb-aside-ic {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  flex: none;
  border-radius: var(--dsw-radius-sm, 8px);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.cb-aside-ic .cb-ic { width: 14px; height: 14px; }
.cb-aside-h > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cb-aside-h .cb-ic { color: var(--dsw-alias-label-secondary); }
.cb-aside-n { margin-left: auto; font-size: 10px; font-weight: 400; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-task-card { padding: 6px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
.cb-task { display: flex; align-items: center; gap: 8px; padding: 6px 0; font-size: 12px; color: var(--dsw-alias-label-primary); }
.cb-task .cb-ic { color: var(--dsw-alias-brand-primary); }
.cb-task[data-done="true"], .cb-task[data-done="true"] .cb-ic { color: var(--dsw-alias-state-success-primary); }
/*
 * 输入区重排（2026-11-18 大王：「下面的输入框也挤到一团」）：
 * 原来固定 34px 单行 —— 模型按钮 + 图标 + 输入框 + 发送键全挤一行，
 * 在 268px 宽的面板里输入框只剩几十像素。
 * 改成纵向两段：模型选择占一行，输入框 + 发送占一行。
 */
.cb-input {
  margin-top: auto; flex: none;
  display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 6px;
  padding: 8px; border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  box-sizing: border-box;
}
/* 输入行：图标 + 输入框 + 发送键 */
.cb-input-row {
  /* 输入行独占一整行（上面一行放模型/技能按钮） */
  flex: 1 1 100%;
  display: flex; align-items: center; gap: 6px; min-width: 0;
  height: 30px; padding: 0 4px 0 6px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  box-sizing: border-box;
}
.cb-input > .cb-ic { color: var(--dsw-alias-brand-primary); }
/*
 * 发送按钮（2026-11-18 修正）：
 * 上一版只把形状改成圆形，颜色还是品牌蓝 —— 大王指出来了。
 * 截图里是薄荷绿，改用主题的 success 色（亮暗主题都跟随）。
 */

/* ── 素材库：三栏外壳（与文案台同一套观感）──────────────────────────────── */
.vp-body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 0;
  padding: 0;
}

/* .vp-libhead / .vp-libmark / .vp-libname 已删：
   左栏那条「库 / 工作台」标题行已移除，现在搜索框直接打头，
   与文案台 .cb-search、写作台 .wbg-search 一致。 */
/* .vp-libroot 已删：素材库左栏「库」下面那行完整路径不显示了。
   它原先 flex:1 0 100% 独占一整行，删掉后左栏头部从两行收成一行。 */
/* 搜索框现在是左栏第一个元素（标题行已删），上边距补到 12px 与右/下对齐 */
.vp-tree .vp-search { margin: 12px 12px 6px; }
/* .vp-tree .vp-treeops 已删（同上） */
.vp-tree .vp-treehead { margin: 0 12px; padding: 2px 0 6px; }
.vp-treelist { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 8px 8px; }
.vp-treelist::-webkit-scrollbar { width: 7px; }
.vp-treelist::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2); border-radius: 4px; }
/* （原 .vp-libfoot 左栏底部工具条已取消：📂 挪到顶栏，左栏底部不再有工具条） */
.vp-iconbtn[data-on="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }
/* 左栏拖动条（2026-11-26 大王说「做成可以拖动宽度的」）：拖动逻辑其实早就有，
   只是这条 4px 是全透明的，不 hover 根本看不见，看着像不能拖。
   现在常显一根 1px 细线，hover 时变 2px 品牌色，一眼看得出这里能拖。 */
.vp-splitter {
  cursor: col-resize;
  border-radius: 4px;
  flex: 0 0 6px;
  position: relative;
  background: transparent;
}
.vp-splitter::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; width: 1px; transform: translateX(-50%); background: var(--dsw-alias-border-l1); }
.vp-splitter:hover::before { width: 2px; background: var(--dsw-alias-brand-primary); }
/* 右栏目录拖动条（2026-11-26）：6px 透明热区，hover 出一条品牌色竖线。
   目录栏自己有 border-left，静息态再画线会和边框叠成两道，所以只在 hover 时出现。 */
.vp-toc-split { flex: 0 0 6px; cursor: col-resize; background: transparent; position: relative; z-index: 2; }
.vp-toc-split::after { content: ''; position: absolute; top: 0; bottom: 0; left: 2px; right: 2px; background: transparent; transition: background .12s ease; }
.vp-toc-split:hover::after { background: var(--dsw-alias-brand-primary); opacity: .45; }
/*
 * 素材库文档列 = 纸面宿主（2026-11-18 与文案台统一）：
 * 背景透明（纸面由 .dn-reader::before 画），无圆角。
 * 原来是 bg-base，暗色下与正文纸面(35,35,36)深浅不同，看着是两块。
 */
.vp-doccol {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  container-type: inline-size;
  container-name: doccol;
  background: transparent;
  border-radius: 0;
}
.vp-editor {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.vp-doc { /* 缩小四周留白，让编辑/阅读区变大（2026-11-18 大王要求） */ padding: 12px 24px 16px; box-sizing: border-box; overflow: hidden; }

.vp-docbar { min-height: 0; height: auto; padding: 0; margin: 0 0 2px; border-bottom: 0; }

.vp-docfoot b { font-weight: 600; color: var(--dsw-alias-label-secondary); }
/*
 * 2026-11-25 大王要求「素材库的目录最底下和阅读区的最底下这条线做齐平」。
 *
 * 第一版给目录栏加了 margin-bottom: 38px，以为「让开文档底栏的高度」就齐了；
 * 实际效果是目录栏整体缩短 38px，它的脚注横线反而比阅读区底栏横线高了 43px。
 *
 * 正确的做法：两栏都占满到栏底（不缩），把**目录脚注做得和文档底栏一样高**
 * （都是 38px、都有 1px 上边框），于是「N / M + 进度条」那条线自然和
 * 「字数 / 段落 / 分钟 / 已保存」那条线落在同一个 y 上，两栏底边也齐。
 */
/* 目录栏色条（2026-11-26 大王纠偏：色条属于右栏目录栏，不属于左栏文件树）。
   画在栏的左边缘（与阅读区交界处），和文案台 .cb-aside[data-split="true"] 同一套做法。
   宽度已由 inline style 的 tocW 决定，这里的 268px 只是首帧兜底。 */
.vp-toc {
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--dsw-alias-border-l1);
  overflow: hidden;
  flex: 0 0 268px;
  width: 268px;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  box-shadow: inset 2px 0 0 0 var(--dsw-alias-brand-primary);
}

.vp-toc-item { font-size: 12px; }
.vp-tocrail { background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1)); box-shadow: inset 2px 0 0 0 var(--dsw-alias-brand-primary); }
/* ── 写作台（三栏占位排版）─────────────────────────────────────────────── */
.wbg-root { flex-direction: row; }
.wbg-ic { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
/* 左栏 240 */
.wbg-list { width: 240px; flex: none; min-height: 0; display: flex; flex-direction: column; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1)); }
.wbg-search { margin: 12px 12px 4px; height: 30px; flex: none; display: flex; align-items: center; gap: 6px; padding: 0 8px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); font-size: 12px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 8px 12px; }
/*
 * 左栏分区标题（2026-11-18 需求10）：
 * 「正文」「设定」两个大区，原来和卷章用同一档 11px 灰字，分不出来。
 * 现在放大到 13px、加粗、上色区分：正文蓝（主角）、设定琥珀（辅助）。
 *
 * 2026-11-22 大王选定方案 B：改成和素材库固定分类同款的「图标胶囊」——
 * 1px 描边 + 8px 圆角 + 卡片底 + 前置类型图标，分区线（.wbg-sep）因此不再需要。
 * 选择器写成 .wbg-vol.wbg-sect（特异度 0,2,0）：这两行同时挂着 .wbg-vol，
 * 而 .wbg-vol 在本文件里排得更靠后，单类选择器会被它的 padding 覆盖掉。
 */
.wbg-vol.wbg-sect {
  margin: 3px 4px;
  padding: 6px 8px;
  min-height: 30px;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-1);
  font-size: 13px;
}
.wbg-vol.wbg-sect:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.wbg-sect-ic { color: currentColor; opacity: .85; }
.wbg-sect .wbg-vol-t { font-size: 13px; font-weight: 700; letter-spacing: .01em; }
.wbg-sect .wbg-vol-n { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 16px; padding: 0 5px; box-sizing: border-box; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); font-size: 10px; font-weight: 500; font-variant-numeric: tabular-nums; }
.wbg-sect[data-kind="body"] { color: var(--dsw-alias-brand-primary); }
.wbg-sect[data-kind="setting"] { color: var(--dsw-alias-state-warn-primary); }
/* 人物板块（2026-11-24 新增）：用语义色里的紫，和正文蓝 / 设定琥珀区分开 */
.wbg-sect[data-kind="character"] { color: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
.wbg-sect[data-kind="body"] .wbg-vol-t,
.wbg-sect[data-kind="body"] .wbg-vol-caret { color: var(--dsw-alias-brand-primary); }
.wbg-sect[data-kind="setting"] .wbg-vol-t,
.wbg-sect[data-kind="setting"] .wbg-vol-caret { color: var(--dsw-alias-state-warn-primary); }
.wbg-sect[data-kind="character"] .wbg-vol-t,
.wbg-sect[data-kind="character"] .wbg-vol-caret { color: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }

.wbg-vol { display: flex; align-items: center; gap: 6px; padding: 8px 6px 4px; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.wbg-vol[data-open="false"] { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font-weight: 500; }
.wbg-vol-caret { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-vol-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbg-vol-n { flex: none; font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }

.wbg-ch:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.wbg-ch[data-active="true"] { background: var(--dsw-alias-bg-layer-2); box-shadow: 0 1px 2px rgba(0, 0, 0, .06); }
.wbg-ch-n { flex: none; font-family: 'Consolas', monospace; font-size: 10px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-ch-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); }
.wbg-ch[data-active="true"] .wbg-ch-t { color: var(--dsw-alias-brand-primary); font-weight: 600; }
.wbg-ch-w { flex: none; font-size: 10px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
/* 2026-11-22 起两个分区都是胶囊，不再需要分隔线；保留元素只为留一点垂直间距 */
.wbg-sep { height: 0; margin: 6px 0 0; background: none; }
/* ── 设定 / 人物 区（2026-11-24 大王重做：设定平铺单文件 + 人物独立板块）────────
 * 大王原话：「写作区的设定板块重做，不要分组和子文件了。新建项目的时候固定的
 * 设定子文件为，大纲、情节线，地图。」「人物单独做板块，板块位置调整，
 * 正文改为第一个板块，然后是设定，最后人物。」
 *
 * 所以这里只剩一种行：.wbg-set。设定一行一篇、人物一人一篇，都是平铺（没有分组、
 * 没有子条目），行右侧显示字数（人物有阵营时显示阵营）。
 * 三种历史样式（.wbg-set-kind / .wbg-set-entry / .wbg-set-group）连同它们的 caret、
 * 条目数胶囊、导引线、＋ 按钮全部删掉 —— 分组结构没了，样式留着就是死代码。
 *
 * 颜色一律走主题令牌；圆角只用 4px / var(--dsw-radius-sm, 8px)（画风约束：档位总数有上限）。
 * ────────────────────────────────────────────────────────────────────── */
.wbg-set { display: flex; align-items: center; gap: 6px; padding: 5px 6px; border-radius: var(--dsw-radius-sm, 8px); position: relative; cursor: pointer; box-sizing: border-box; }
.wbg-set:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.wbg-set-ic { flex: none; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-set-t { flex: 1; min-width: 0; }
.wbg-set-t b { display: block; font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 右侧的字数 / 阵营：单行、次级色、等宽数字，不再另起一行 */
.wbg-set-w { flex: none; font-size: 10px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); white-space: nowrap; }
.wbg-set-camp { max-width: 68px; overflow: hidden; text-overflow: ellipsis; color: var(--dsw-alias-brand-primary); opacity: .85; }
.wbg-set-sole .wbg-set-t b { font-weight: 450; }
.wbg-set-sole[data-active="true"] { background: var(--dsw-alias-bg-layer-2); }
.wbg-set-sole[data-active="true"] .wbg-set-t b { color: var(--dsw-alias-brand-primary); font-weight: 600; }
.wbg-setk-input { flex: 1 1 auto; min-width: 0; font-size: 11px; font-weight: 600; }
/* 中栏 自适应 */
.wbg-doc { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--dsw-alias-bg-base); /* 同上：边距由容器给 */ padding: 12px 24px 16px;
  /* 同上：兜底裁剪 */ overflow: hidden; }
/* .wbg-doc-head / .wbg-doc-title 已与 .cb-doc-head 统一（方案 3C） */
.wbg-doc-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wbg-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 8px; font-size: 11px; font-weight: 500; color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); background: var(--dsw-alias-state-business-tertiary, var(--dsw-alias-bg-layer-2)); }
.wbg-pill-grey { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.wbg-toolbar { display: flex; align-items: center; gap: 2px; width: fit-content; max-width: 100%; margin: 12px 0 0; padding: 4px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); white-space: nowrap; }
/* ══ 写作台接真实数据（2026-11-17）══════════════════════════════════════ */
/* 搜索框从「假 div」变成真 input */
.wbg-search-field { flex: 1; min-width: 0; border: 0; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; padding: 0; }
.wbg-search-field::placeholder { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-hint { padding: 16px 8px; font-size: 11px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); text-align: center; }

/* 左栏空状态 */
.wbg-empty { padding: 24px 12px; text-align: center; }
.wbg-empty-t { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.wbg-empty-s { margin-top: 6px; font-size: 11px; line-height: 1.65; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-empty-btn { margin-top: 8px; height: 26px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; cursor: pointer; }
.wbg-empty-btn:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }

/* 项目切换条（2026-11-26 美化：书本图标 + 13.5px 轻卡片，压过下级正文/设定/人物） */
.wbg-projs { padding: 6px 8px 8px; display: flex; flex-direction: column; gap: 4px; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 70%, transparent); margin-bottom: 4px; }
.wbg-projs-k { padding: 0 4px 4px; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-proj { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 7px 10px; margin-bottom: 0; border: 1px solid transparent; border-radius: var(--dsw-radius-sm, 8px); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13.5px; font-weight: 600; text-align: left; cursor: pointer; transition: background .12s ease, border-color .12s ease, color .12s ease; }
.wbg-proj:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.wbg-proj-ic { flex: none; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-proj[data-active="true"] .wbg-proj-ic { color: var(--dsw-alias-brand-primary); }
/*
 * 原地改名的输入框（2026-11-19 大王要求：不要弹窗，就在标题原地改）。
 * 三个板块共用一套观感：字号跟随所在行、底色透明、只用一圈品牌色描边表示「正在编辑」。
 * 不额外加重背景 —— 一加就和选中的行撞色，看不出哪个是输入框。
 */
.wbg-proj-edit { cursor: default; }
.wbg-nameinput { flex: 1 1 auto; min-width: 0; box-sizing: border-box; padding: 0 6px; margin: -1px 0; border: 1px solid var(--dsw-alias-brand-primary); border-radius: var(--dsw-radius-sm, 8px); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: inherit; line-height: inherit; outline: none; }
.wbg-nameinput-vol { font-size: 11px; font-weight: 600; }
.wbg-nameinput-ch { font-size: 12px; }
/* 改名失败的提示：跟在标题行下面的小红字，不再是个带输入框的浮条 */
/* 新建输入行（2026-11-24）：预填默认名的输入框 + 确定 / 取消，确认才落盘 */
.wbg-newitem { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 3px 8px 3px 14px; box-sizing: border-box; }
.wbg-newitem-input { flex: 1 1 auto; min-width: 0; }
.wbg-newitem-tip { flex: 1 1 100%; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.wbg-inline-tip { flex: none; margin: 0 12px 6px; padding: 4px 8px; border-radius: var(--dsw-radius-sm, 8px); background: var(--dsw-alias-bg-layer-1); font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
/* 项目选中态（2026-11-26：柔和品牌微底 + 细描边 + 精致章数胶囊） */
.wbg-proj[data-active="true"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1)); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-label-primary); font-weight: 650; }
.wbg-proj[data-active="true"] .wbg-proj-t { color: var(--dsw-alias-brand-primary); font-weight: 650; }
.wbg-proj-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbg-proj-n { flex: none; min-width: 18px; height: 18px; padding: 0 5px; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); font-size: 10px; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); }

/* 卷/章可点（设定项的可点样式在上面「设定区三层」里） */
.wbg-vol { cursor: pointer; }
.wbg-ch {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm, 8px);
  font-size: 12px;
  line-height: 1.35;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
/* 未写的章（没有正文文件）看着是灰的，但仍可点（只是点了没反应） */

/* 中栏空状态 */
.wbg-empty-doc { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 40px 24px; text-align: center; }
.wbg-empty-icon { font-size: 22px; line-height: 1; opacity: .5; }
.wbg-empty-title { margin: 0; font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.wbg-empty-sub { font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); max-width: 320px; }

/* 标题行里把「阅读/编辑」推到右边 */
.wbg-dn-spacer { flex: 1 1 auto; min-width: 8px; }

/* 编辑态：与素材库/文案台同一套（真实 \n 靠 pre-wrap，绝不产生富文本节点） */
.wbg-edit-wrap { flex: 1; min-height: 0; display: flex; padding: 8px 0 24px; }
.wbg-editor-surface {
  flex: 1; min-height: 0; overflow-y: auto; outline: none;
  white-space: pre-wrap; word-break: break-word;
  /* 首行对齐：同文案台，靠容器 padding 定位（照素材库）*/ font-size: 15px; line-height: 1.95; color: var(--dsw-alias-label-primary); caret-color: var(--dsw-alias-label-primary); }

/* 场景分隔符（正文里的三个连续短横线） */
.wbg-scene-sep { margin: 16px 0; text-align: center; font-size: 10px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); opacity: .55; user-select: none; }

/* 底部错误与保存状态 */
.wbg-foot-err { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-state-error-primary); }

/* 工具条按钮：真 button，必须重置浏览器默认样式（暗色下否则会露白底） */
.wbg-tb { border: 0; background: none; font: inherit; cursor: pointer; }
.wbg-tb:disabled { opacity: .45; cursor: default; }
.wbg-tb:disabled:hover { background: none; color: var(--dsw-alias-label-secondary); }
.wbg-tb:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }

/* 时间线 / 大纲面板（右栏位置，只读） */
.wbg-outline { width: 268px; flex: none; min-height: 0; display: flex; flex-direction: column; border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1)); }
.wbg-outline-h { flex: none; display: flex; align-items: center; gap: 6px; padding: 12px 12px 8px; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.wbg-outline-x { flex: none; width: 22px; height: 22px; display: grid; place-items: center; border: 0; border-radius: 4px; background: none; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font: inherit; font-size: 12px; cursor: pointer; }
.wbg-outline-x:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.wbg-outline-body { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 12px; }
.wbg-outline-vol { padding: 8px 0 4px; }
.wbg-outline-vt { padding: 0 4px 4px; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.wbg-outline-ch { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 4px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.wbg-outline-ch:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.wbg-outline-cn { flex: none; font-size: 10px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font-variant-numeric: tabular-nums; }
.wbg-outline-ct { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbg-outline-cw { flex: none; font-size: 10px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font-variant-numeric: tabular-nums; }

/* 新建项目：左栏底部的小圆按钮 */
.wbg-newproj { position: absolute; left: 202px; bottom: 16px; z-index: 5; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 15px; line-height: 1; cursor: pointer; box-shadow: 0 2px 8px rgba(0, 0, 0, .18); }
.wbg-newproj:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }

/* 新建项目输入条：照素材库 vp-deletebar 的做法（不用 window.prompt —— Electron 没有） */
/* 新建项目输入条（2026-11-18 改）：
   原来是 position:absolute + left:50% + bottom:52px 的浮层，但没有定位祖先，
   结果贴到整个窗口底部，离点击处太远。现在走正常文档流，紧跟「项目 ＋」标题行。
   左栏最窄 160px，所以改成两行：第一行标签，第二行 输入框 + 确定 + 取消。 */
/* 新建项目输入条（2026-11-26：去掉生硬粗蓝框与重黑阴影，改成清爽内联轻卡片） */
.wbg-newproj-bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 8px 6px; padding: 8px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
.wbg-newproj-k { flex: 1 1 100%; font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.wbg-newproj-input { flex: 1 1 0; min-width: 0; height: 28px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12.5px; outline: none; transition: border-color .12s ease; }
.wbg-newproj-input:focus { border-color: var(--dsw-alias-brand-primary); }
.wbg-newproj-go, .wbg-newproj-x { flex: none; height: 28px; padding: 0 9px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px; cursor: pointer; transition: background .12s ease, opacity .12s ease, color .12s ease; }
.wbg-newproj-go { border-color: transparent; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base)); font-weight: 600; }
.wbg-newproj-go:hover { opacity: .9; }
.wbg-newproj-x:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
/* 结构编辑输入条的错误提示：占满一行，红字，别把输入框挤变形 */
.wbg-newproj-tip { flex: 1 1 100%; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
/*
 * 写作区左栏的 ＋ 按钮（2026-11-18 大王改定布局）：
 *   「正文」分区标题行右侧 1 个 = 新建卷（项目级操作，加在最后）
 *   每一卷行右侧 1 个          = 给这一卷新建章（会真建空正文文件）
 * 平时淡着不抢眼（0.55，触屏没有 hover 也看得见），移上去才亮起来；
 * 章行没有这个入口 —— 章只给右键菜单。
 */
.wbg-vol-add {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  opacity: .55;
  transition: opacity .12s ease, background .12s ease, color .12s ease;
}
.wbg-vol:hover .wbg-vol-add, .wbg-vol-add:focus-visible { opacity: 1; }
.wbg-vol-add:active { opacity: 1; }
.wbg-vol-add:hover {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-brand-primary);
}

/* 轻提示 */
.wbg-toast { position: absolute; left: 50%; bottom: 56px; transform: translateX(-50%); z-index: 70; max-width: 70%; padding: 6px 12px; border-radius: 8px; background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 8px 24px rgba(0, 0, 0, .3); pointer-events: none; }

.wbg-tb { height: 26px; min-width: 26px; padding: 0 8px; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.wbg-tb[data-on="true"] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: 0 1px 2px rgba(0, 0, 0, .07); }
.wbg-tb-sep { width: 1px; height: 14px; margin: 0 4px; background: var(--dsw-alias-border-l2); }
.wbg-prose { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 0 24px; font-size: 13px; line-height: 1.9; color: var(--dsw-alias-label-primary); }
.wbg-prose p { margin: 0 0 16px; }
.wbg-p-quote { padding-left: 12px; border-left: 2px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.wbg-p-ins { padding: 2px; border-radius: 4px; background: var(--dsw-alias-state-success-tertiary, var(--dsw-alias-bg-layer-2)); }
.wbg-p-mem { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-caret { display: inline-block; width: 1.5px; height: 1.05em; margin-left: 2px; vertical-align: -2px; background: var(--dsw-alias-brand-primary); animation: wbg-blink 1.2s steps(1) infinite; }
@keyframes wbg-blink { 0%, 66% { opacity: 1; } 66.01%, 100% { opacity: 0; } }
.wbg-doc-foot { flex: none; height: 38px; display: flex; align-items: center; gap: 16px; padding: 0 40px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-doc-foot b { font-weight: 600; color: var(--dsw-alias-label-secondary); }

.wbg-foot-right .wbg-ic { color: var(--dsw-alias-state-success-primary); }
/* 右栏 268 */
.wbg-aside-h .wbg-ic { color: var(--dsw-alias-label-secondary); }
/* ── 审查修订（2026-11-16）：盒模型 / 行宽 / 溢出 / 选中态 / 小字对比度 ──── */
/*
 * 五条修订，都只覆盖同名选择器，不动原规则：
 *   1. 栏宽显式 border-box —— 宿主重置一旦丢失，24px padding 会把 240 撑成 267
 *   2. 正文加 max-width —— 1440 下 53 字/行、2560 下 132 字/行都不可读
 *   3. 工具条允许横向滚动 —— 窄窗下 fit-content 会把「压缩 / 复制公众号格式」整段切掉
 *   4. 选中态加品牌色左竖条 —— 亮色下 bg-layer-1 与列表底只差 1.06:1，等于看不出选的是哪篇
 *   5. 11px 及以下元信息提到 label-secondary —— label-tertiary 在浅底只有 3.42:1，低于 AA 4.5:1
 */
.cb-list, .cb-aside, .cb-doc, .wbg-list, .wbg-aside, .wbg-doc { box-sizing: border-box; }
.cb-search, .cb-input, .wbg-search { box-sizing: border-box; }
/* 2. 行宽上限：正文 / 标题 / 底栏同宽，避免标题贴左而正文居中 */
/*
 * 中栏内容的统一限宽居中（原规则）。
 *
 * ⚠️ 2026-11-18 补：原来漏了阅读栏 .vpb-bar，导致
 *   标题/正文/页脚被限宽 760 居中，而阅读栏仍贴左 ——
 *   中栏宽于 760px 时首字就对不上（大王反馈的问题）。
 */
.cb-doc-head, .cb-prose, .cb-doc-foot, .cb-doc > .vpb-bar, .cb-edit-wrap,
.wbg-doc-head, .wbg-prose, .wbg-doc-foot, .wbg-doc > .vpb-bar, .wbg-edit-wrap {
  width: 100%; max-width: 760px; margin-left: auto; margin-right: auto;
}

/* 3. 工具条：窄了就横向滚，绝不裁掉后半段 */
.cb-toolbar, .wbg-toolbar { box-sizing: border-box; overflow-x: auto; overflow-y: hidden; }
.cb-toolbar::-webkit-scrollbar, .wbg-toolbar::-webkit-scrollbar { height: 4px; }
.cb-toolbar::-webkit-scrollbar-thumb, .wbg-toolbar::-webkit-scrollbar-thumb {
  background: var(--dsw-alias-border-l2); border-radius: 4px;
}
/* 4. 选中态：白底 + 阴影之外再加一根品牌色竖条 */
.cb-list-item, .wbg-ch, .wbg-set {
  position: relative; cursor: pointer; box-sizing: border-box;
}
.cb-list-item[data-active="true"], .wbg-ch[data-active="true"], .wbg-proj[data-active="true"], .vp-tree-row[data-active="true"] {
  box-shadow: inset 2px 0 0 0 var(--dsw-alias-brand-primary), 0 1px 2px rgba(0, 0, 0, .05);
}
.cb-list-item:hover, .wbg-ch:hover, .wbg-set:hover, .vp-tree-row:hover, .vp-toc-item:hover {
  background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2));
}
/* 5. 小字对比度：11px 以下一律次级色，并禁止折行 */
.cb-list-t small, .cb-list-n, .cb-aside-n, .cb-doc-meta, .cb-doc-foot,
.wbg-ch-w, .wbg-vol-n, .wbg-aside-n, .wbg-doc-meta, .wbg-doc-foot {
  color: var(--dsw-alias-label-secondary);
}
/* .wbg-set-t small 2026-11-24 移除：设定区改版后每行单行，不再有 second-line 小字 */
.cb-list-t small, .wbg-ch-w {
  display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
/* 6. 灰 pill 改描边式：bg-layer-2 在亮色是纯白（与正文底同色，chip 直接消失），
      在暗色又和 12% 品牌混色撞近似色（两个 pill 分不出来） */
.cb-pill-grey, .wbg-pill-grey {
  background: transparent;
  border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
}
/* 7. 列表图标与两行文字对齐（原来垂直居中，飘在两行之间的空隙里）
      .wbg-set-ic 2026-11-24 移出这条：设定区改版后每行是单行，不再需要往下压 2px */
.cb-list-doc { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); align-self: flex-start; margin-top: 2px; }
/* ── 回收站板块（2026-11-16）：顶栏 ⟳ + 第四板块 .tb-* ─────────────────── */
/* 1. 顶栏刷新：紧挨工作区选择器左侧，只吃主题 token */
/* 顶栏最右的回收站入口：与 ⟳ 同尺寸的方按钮，当前在回收站时点亮 */
/* .wb-trash 已删：回收站按钮改用 .wb-action（圆形图标+文字，2026-11-18）。 */
/* 借用的 .wb-sw-icon 在圆形按钮里是 40px 圆底，这里要还原成裸图标 */
/* .wb-trash .wb-sw-icon 已删（同上） */
/* .wb-trash .wb-sw-icon:hover 已删（同上） */

/* .wb-reload 已删：打开文件夹/刷新改用 .wb-action（圆形图标+文字，2026-11-18）。 */
/* 2. 板块外壳：说明 + 库根 + 按钮 一行头，下面整块可滚 */
.tb-root { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--dsw-alias-bg-base); }
.tb-head { flex: none; display: flex; align-items: flex-start; gap: 12px; padding: 12px 24px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.tb-head-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.tb-title { font-size: 13px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.tb-hint { margin: 0; font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-secondary); }
.tb-rootline { display: flex; align-items: center; gap: 6px; min-width: 0; }
.tb-root-k { flex: none; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.tb-root-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: Consolas, monospace; font-size: 10px; color: var(--dsw-alias-label-secondary); }
.tb-actions { flex: none; display: flex; align-items: center; gap: 6px; }
.tb-confirm { display: flex; align-items: center; gap: 6px; }
.tb-btn { height: 26px; padding: 0 8px; display: inline-flex; align-items: center; gap: 4px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; white-space: nowrap; cursor: pointer; }
.tb-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.tb-btn:disabled { opacity: .45; cursor: default; }
.tb-btn:disabled:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); }
.tb-btn-danger { color: var(--dsw-alias-state-error-primary); }
.tb-btn-danger:hover { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.tb-error { flex: none; margin: 8px 24px 0; padding: 6px 8px; border-radius: 6px; background: var(--dsw-alias-bg-layer-1); font-size: 12px; line-height: 1.6; color: var(--dsw-alias-state-error-primary); }
/* 3. 分组列表：一组一张卡，组头深一档；条目行 = 图标 + 名字/时间 + 恢复 */
.tb-scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; padding: 12px 24px 24px; }
.tb-empty { padding: 40px 0; text-align: center; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.tb-group { flex: none; display: flex; flex-direction: column; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm, 8px); background: var(--dsw-alias-bg-layer-1); overflow: hidden; box-sizing: border-box; }
.tb-group-h { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.tb-group-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tb-group-n { flex: none; font-size: 10px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
.tb-row { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--dsw-alias-border-l1); box-sizing: border-box; }
.tb-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.tb-row-ic { width: 14px; height: 14px; flex: none; fill: none; stroke: var(--dsw-alias-label-secondary); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.tb-row-t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.tb-row-name { font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tb-row-time { font-size: 10px; line-height: 1.5; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.tb-restore { flex: none; height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 11px; white-space: nowrap; cursor: pointer; }
.tb-restore:hover { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.tb-restore:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

/* ── 文档工具条美化（2026-11-16）：对齐文案台 .cb-toolbar 观感 ─────────────── */
/* 整条：圆角描边 pill 容器。宽度 fit-content，窄了横向滚；有下拉展开时 overflow 放开
   （横向滚动的祖先一定会裁掉绝对定位子元素，所以展开期间临时退回 visible）。 */
/*
 * 阅读栏（2026-11-18 v2）：纸面上的一行控件，不再是独立卡片。
 *
 * 大王要求：做成一个整体、颜色一致、不要边框；窄窗口时文字不超出。
 * 做法：
 *   · 无边框、透明背景 —— 和正文同一张纸
 *   · padding 归零 —— 控件左边缘和正文对齐
 *   · min-width: 0 + 可收缩项 —— 窄窗口先省略字数/状态，按钮组不压缩
 *   · 隐藏滚动条 —— 极窄时仍可横向滚动，但不显示滚动条
 */
/*
 * 阅读栏（2026-11-18 需求6）：
 * 原来是一条裸行，格式工具条才是那个方框。
 * 现在格式按钮全去掉，阅读按钮独占一行，所以给它补上方框样式。
 * flex-wrap 让窄面板时按钮换行而不是溢出。
 */
.vpb-bar {
  position: relative;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 8px;
  flex: none;
  width: fit-content;
  max-width: 100%;
  min-width: 0;
  padding: 5px 8px;
  margin: 12px 0 0;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  box-sizing: border-box;
}
/*
 * 文案台 / 写作台的阅读栏要自己补左右边距（2026-11-18 修排版）。
 * 素材库那边由 .vp-doc 的 padding: 24px 40px 提供，这两个板块的
 * .cb-doc / .wbg-doc 没有左右 padding，所以不补的话阅读栏会贴左边缘。
 * 上边距也给足，和上面那条 Markdown 工具条分开。
 */
/*
 * 阅读栏在文案台/写作台要自己补左右边距（素材库那边由 .vp-doc 的 padding 提供）。
 * ⚠️ max-width 必须把左右 margin（共 40px）扣掉 —— 否则 100% + 40px 会溢出到
 * 右边的写作助手区（2026-11-18 大王截图指出）。
 */
/*
 * 阅读栏上下间距。
 * ⚠️ 只写上下 margin —— 左右必须留给居中组的 margin:auto，
 *    写成简写 margin: 8px 0 2px 会把左右重置成 0，阅读栏就又贴左了。
 */
/*
 * 文案台/写作台的阅读栏：
 *   · width 改成 100% —— 原来的 fit-content 让它宽度由内容决定，
 *     导致居中组的 margin:auto 没有多余空间可分配，仍然贴左（2026-11-18 修）
 *   · 内容靠 flex 排列，不需要 fit-content
 *   · 上下间距单独写，避免简写覆盖 margin-left/right: auto
 */
.cb-doc > .vpb-bar, .wbg-doc > .vpb-bar {
  width: 100%;
  margin-top: 4px; margin-bottom: 6px;
  padding: 4px 8px;
  border-color: color-mix(in srgb, var(--dsw-alias-border-l1) 65%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 60%, transparent);
}
.vpb-bar[data-menu="true"] { overflow: visible; }
/*
 * 极窄时藏掉次要信息（2026-11-18）：
 * 容器查询不可靠，用 vpb-bar 自己的宽度做不了；改用「先省略、再隐藏」的渐进策略 ——
 * 字数与状态是可选的，控件组一定要看得见。
 * 这里用 scroll 容器 + 子项 flex-shrink 的自然行为，再给状态文字设上限。
 */

/* 字数/状态可收缩：窄窗口先省略这两个，控件组保持 */
/* 2026-11-18：字数只在文档底部显示。工具条不传字数时 span 是空的，
   :empty 选中它就隐藏，紧跟的竖分隔线也一起隐藏，避免留下孤零零的线 */
.vpb-info:empty { display: none; }
.vpb-info:empty + .vpb-sep { display: none; }

.vpb-bar::-webkit-scrollbar { height: 0; display: none; }
.vpb-bar::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2); border-radius: 4px; }
.vpb-bar :focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
/* 组内每个控件是 pill：26px 高、8px 内边距、4px 圆角、12.5px 字号 */

.vpb-pill {
  flex: 0 0 auto;
  height: 26px;
  min-width: 26px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
  transition: background .12s, color .12s;
}
.vpb-pill:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.vpb-pill[data-on="true"], .vpb-pill[data-open="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.vpb-pill:disabled { opacity: .35; cursor: default; }
.vpb-pill:disabled:hover { background: none; color: var(--dsw-alias-label-secondary); }
.vpb-ib { font-size: 12px; padding: 0 6px; }
/* 图标按钮（查找 / 复制全文）：符号比文字按钮抬 1px，省得看着偏小 */
.vpb-ib-icon { font-size: 13px; padding: 0 6px; }
.vpb-ib-danger:hover { color: var(--dsw-alias-state-error-primary); }
/* 文件信息 / 分组 / 竖分隔条（对齐 .cb-tb-sep） */
.vpb-info {
  max-width: 96px;
  flex: 0 0 auto;
  padding: 0 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
/*
 * 阅读栏首字对齐（2026-11-18 最终定案，像素扫描实测）：
 *
 * 问题：阅读栏「17830 字」的「1」比正文首字右 7px。
 *   · 900 / 1200 / 1600 三种中栏宽度下都是 7px —— 是固定偏移，与宽度无关
 *   · 来源：.vpb-info 的 padding-left: 6px + 字形差约 1px
 *
 * 素材库没有这个问题，因为它不要求和正文首字对齐；
 * 文案台/写作台有这个要求，所以第一个元素的左内边距要去掉。
 *
 * 另外：阅读栏原本 width: fit-content，导致居中组（max-width:760 + margin:auto）
 * 对它无效，中栏宽于 760px 时会贴左、与标题错开。已改成 width: 100%。
 */
.cb-doc > .vpb-bar > .vpb-info:first-child,
.wbg-doc > .vpb-bar > .vpb-info:first-child {
  padding-left: 0;
  /* -1px：11px 字号的字形左侧留白比标题(18px)/正文(15px)少，笔画偏右 1px */
  margin-left: -1px;
}
.vpb-bar { min-height: 34px; }
.vpb-info-empty { opacity: .7; }
.vpb-grp { flex: 0 0 auto; display: flex; align-items: center; gap: 2px; }
.vpb-sep { flex: 0 0 auto; width: 1px; height: 13px; margin: 0 4px; background: var(--dsw-alias-border-l1); opacity: .7; }
/* 字号改成下拉（2026-11-18 大王要求）：原来 A- / 值 / A+ 三段式已删 */
/* 自绘小下拉（.vp-newdrop 那套的观感，不用原生 select） */
.vpb-drop { position: relative; flex: 0 0 auto; display: flex; }
.vpb-droplabel { max-width: 96px; overflow: hidden; text-overflow: ellipsis; }
.vpb-caret { flex: none; font-size: 10px; line-height: 1; opacity: .55; }
/* 字体下拉在「跟随主题」时没有文字，只剩图标；空 span 会把图标和 ▾ 顶开，收掉。 */
.vpb-droplabel:empty { display: none; }
/* 底色下拉的触发器：半黑半白的圆（2026-11-26 大王截图样式）。
   左半边用 --dsw-alias-label-primary 填，右半边留空露出按钮底色，两套主题自动翻转。 */
.vpb-contrast { flex: none; width: 13px; height: 13px; box-sizing: border-box; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l2); background-image: linear-gradient(90deg, var(--dsw-alias-label-primary) 0 50%, transparent 50% 100%); }
.vpb-menu { position: absolute; top: calc(100% + 6px); left: 0; z-index: 60; min-width: 132px; max-width: 220px; max-height: min(360px, 60vh); overflow-y: auto; padding: 4px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); box-shadow: 0 10px 30px rgba(0, 0, 0, .45); box-sizing: border-box; }
.vpb-menu::-webkit-scrollbar { width: 6px; }
.vpb-menu::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2); border-radius: 4px; }
.vpb-menu-item { display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 8px; border: 0; border-radius: 4px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 1.35; text-align: left; white-space: nowrap; cursor: pointer; }
.vpb-menu-item:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.vpb-menu-item[data-on="true"] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.vpb-menu-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.vpb-menu-check { flex: none; width: 10px; font-size: 11px; color: var(--dsw-alias-brand-primary); }
/* 保存状态文字：同 pill 文字样式，失败转红 */
.vpb-state {
  max-width: 56px;
  flex: 0 0 auto;
  height: 26px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.vpb-state[data-state="saved"] { opacity: .72; }
.vpb-state[data-state="saving"] { color: var(--dsw-alias-label-tertiary); }
.vpb-state[data-state="error"] { color: var(--dsw-alias-state-error-primary); }/* ── 文件树排序下拉（2026-11-17）────────────────────────────────────────── */
.vp-sortwrap { position: relative; flex: none; }
.vp-sortbtn { display: inline-flex; align-items: center; gap: 2px; }
.vp-sortbtn[data-open="true"] { color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.vp-sortbtn-caret { font-size: 10px; opacity: .6; }
.vp-sortdrop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 60; min-width: 148px; padding: 4px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); box-shadow: 0 10px 30px rgba(0, 0, 0, .28); }
.vp-sortdrop-item { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 6px 8px; border: 0; border-radius: 4px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; text-align: left; cursor: pointer; white-space: nowrap; }
.vp-sortdrop-item:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.vp-sortdrop-item[data-active="true"] { color: var(--dsw-alias-brand-primary); font-weight: 600; }
.vp-sortdrop-t { flex: 1; min-width: 0; }
.vp-sortdrop-ok { flex: none; font-size: 11px; }
.vp-sortdrop-sep { height: 1px; margin: 4px 2px; background: var(--dsw-alias-border-l1); }
.vp-sortdrop-clear { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }

/* ── 右栏助手：会话状态 + 真输入框（2026-11-17）────────────────────────── */
/* 状态文字不再抢 auto（2026-11-18）：让收起按钮独占最右位置，
   否则两者都 margin-left:auto 会互相挤压，按钮被挤没 */
/* 状态胶囊（2026-11-18）：灰底小胶囊，和截图一致 */
.cb-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  font-size: 10px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  white-space: nowrap;
}
.cb-status-dot { width: 5px; height: 5px; border-radius: 50%; flex: none; background: var(--dsw-alias-label-dimmed, var(--dsw-alias-border-l2)); }
.cb-status-dot[data-running="true"] { background: var(--dsw-alias-state-success-primary); }
/*
 * 章节目录（2026-11-24 大王定案方案 B：右栏上下分区，上面目录、下面助手）。
 * 和助手同宽、同一栏内上下排；两块都 flex:1 各占一半，各自滚动。
 */
/*
 * 目录块（2026-11-25 大王定案方案 C「加色条」）：
 * 不再画描边卡片，改成「白底 + 左侧 3px 琥珀色条」的一条色带；
 * 下面助手区是平台灰底 + 左边缘 3px 品牌色条（见 .cb-aside[data-split="true"]）。
 * 两块靠底色交替 + 各自的色条分开，不再靠圆角卡片。
 */
.cb-outline { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; box-shadow: inset 2px 0 0 0 var(--dsw-alias-state-warn-primary); background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
/* 上下内边距收到 5px：行尾那颗 20×20 的收起按钮不能把标题行撑高（2026-11-24）。 */
/* 目录标题行：小号粗体的「栏目名」，左边先是收起按钮（靠阅读区那一侧）。 */
/* 标题行改成固定 30px，和下面助手段的标题行同高（方案 C 的 .hh） */
.cb-outline-h { flex: none; display: flex; align-items: center; gap: 4px; height: 30px; padding: 0 10px 0 11px; box-sizing: border-box; font-size: 10.5px; font-weight: 700; letter-spacing: .06em; color: var(--dsw-alias-label-secondary); }
/* 单段收起按钮：靠行尾（标题字 + 计数之后） */
.cb-outline-toggle { margin-left: auto; }
.cb-aside-toggle { margin-left: auto; }
/* 自己收起来之后只占标题行的高度，把空间让给另一段 */
.cb-outline[data-collapsed="true"] { flex: 0 0 auto; }
.cb-outline-k { flex: none; }
/* 条目数：小圆徽章（方案 C） */
.cb-outline-n { margin-left: 2px; min-width: 16px; padding: 1px 5px; border-radius: 50%; background: var(--dsw-alias-bg-layer-2); font-size: 10px; font-weight: 700; text-align: center; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-outline-body { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 6px; }
.cb-outline-vol { padding: 6px 6px 3px; font-size: 10px; font-weight: 600; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-outline-item { display: flex; align-items: center; gap: 6px; width: 100%; box-sizing: border-box; padding: 4px 6px; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
.cb-outline-item:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
/* 选中项（方案 C）：不铺底色，只换品牌色 + 加粗，跟色条一起读。 */
.cb-outline-item[data-active="true"] { background: transparent; color: var(--dsw-alias-brand-primary); font-weight: 700; }
.cb-outline-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cb-outline-m { flex: none; font-size: 10px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-outline-empty { flex: 1; display: flex; align-items: center; justify-content: center; padding: 12px; font-size: 11px; line-height: 1.6; text-align: center; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
/*
 * 上半区（章节目录）与下半区（助手）之间的隔离线（2026-11-24 大王要求）。
 * aside 有 gap:12px 和 padding:12px，这里用负边距把线拉满整栏宽度，
 * 让它读起来是「两块」而不是「一堆卡片」。
 */
/*
 * 有目录的右栏（data-split=true）：左边缘一条 3px 品牌色条，
 * 目录块自己的琥珀色条盖在它上面 —— 于是上半区琥珀、下半区蓝，各归各的。
 */
/*
 * 两段铺满整栏（2026-11-25 大王要求「目录板块可以铺满，和写作助手是一样的结构」）：
 * 右栏不再用统一内边距包住两块，而是让上（目录）下（助手）各自成为
 * 一条贴边的整栏色带 —— 上段 bg-layer-1 + 琥珀色条，下段平台灰 + 品牌色条，
 * 两块共用一条通栏细线分界。这就是当初方案 C 预览图的结构：
 *   .band { flex: 1 1 0 } + .rail { position:absolute; left:0; width:3px }
 * 这里用 aside 的 inset box-shadow 当「下段的色条」，目录自己的 inset 当上段色条，
 * 因为 padding 归零之后两者都正好压在 x=0。
 */
.cb-aside[data-split="true"] { padding: 0; gap: 0; box-shadow: inset 2px 0 0 0 var(--dsw-alias-brand-primary); }
/* 段内留白改成逐个子项处理（整栏不再有统一 padding） */
.cb-aside[data-split="true"] > .cb-aside-h { flex: none; height: 30px; padding: 0 10px 0 11px; box-sizing: border-box; }
.cb-aside[data-split="true"] > .cb-aside-err,
.cb-aside[data-split="true"] > .cb-chat,
.cb-aside[data-split="true"] > .cb-input { margin-left: 11px; margin-right: 11px; }
/*
 * 输入框沉底后要留出下边距（2026-11-25 大王：底边线被裁掉看不见）：
 * 上面 .cb-input 自带 margin-top: auto 会把它压到栏底，而 split 形态的 .cb-aside 是 padding: 0，
 * 于是 border 底边正好压在栏底线上被裁 1px。这里补 11px，与左右内缩 11px 对齐。
 */
.cb-aside[data-split="true"] > .cb-input { margin-top: 8px; margin-bottom: 11px; }
.cb-aside[data-split="true"] > .cb-aside-sep { margin: 0; opacity: 1; }
/* 两块之间的细线：色条 + 底色交替已经分得开，这条留着当极淡的分界。 */
.cb-aside-sep { flex: none; height: 1px; margin: 0 -12px; background: var(--dsw-alias-border-l1); opacity: .6; }
/*
 * 会话区（2026-11-18 美化）：
 * 原来一整块 bg-layer-2 深色方块显得很重，改成细边框 + 透明底的轻卡片。
 */
/*
 * 会话按钮组（2026-11-24 大王要求：挪到最底下）：
 * 沉到右栏底部后不再需要卡片外框，直接两颗按钮并排贴底。
 */
/*
 * 会话区按钮（2026-11-18 配色；2026-11-24 只剩两颗，危险层已删）：两层
 *   默认（换一个新会话）  透明底 + 细边框
 *   主操作（打开会话）    实心深灰，见下面的 data-primary
 */
.cb-sess-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
  flex: 1 1 auto;
  transition: background .15s, color .15s, border-color .15s;
}
.cb-sess-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
}
/* 主操作（打开会话）：实心深灰，和截图一致 */
.cb-sess-btn[data-primary="true"] {
  background: var(--dsw-alias-bg-layer-2);
  border-color: transparent;
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}
.cb-sess-btn[data-primary="true"]:hover {
  background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-bg-layer-3, var(--dsw-alias-bg-layer-2)));
}

/*
 * 会话两颗小按钮（2026-11-25 大王要求：新会话进助手标题行、打开会话进输入框工具行，
 * 都做小以适配那两行的高度）。颜色 / 描边 / hover / data-primary 全部继承上面的
 * .cb-sess-btn，这里只改尺寸与「不拉伸」——原按钮是 flex: 1 1 auto 用来占满整行的。
 */
.cb-sess-btn.cb-sess-hd { flex: none; height: 20px; padding: 0 7px; border-radius: 4px; font-size: 10.5px; }
.cb-sess-btn.cb-sess-in { flex: none; height: 22px; padding: 0 8px; border-radius: 6px; font-size: 10.5px; }
/* 合并后的「会话 ▾」胶囊按钮与下拉菜单（2026-11-26 方案 4A） */
.cb-sess-wrap { position: relative; flex: none; display: inline-flex; align-items: center; }
.cb-sess-trigger { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; transition: background .12s ease, border-color .12s ease, color .12s ease; }
.cb-sess-trigger:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
.cb-sess-trigger[data-open="true"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.cb-sess-trigger:disabled { opacity: .45; cursor: default; }
.cb-sess-caret { font-size: 9px; opacity: .65; margin-left: 1px; }
.cb-sess-menu { position: absolute; top: calc(100% + 4px); right: 0; z-index: 80; min-width: 152px; padding: 4px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); box-shadow: 0 10px 28px rgba(0, 0, 0, .28); box-sizing: border-box; }
.cb-sess-mitem { display: flex; align-items: center; gap: 7px; width: 100%; box-sizing: border-box; padding: 6px 8px; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; text-align: left; white-space: nowrap; cursor: pointer; transition: background .12s ease, color .12s ease; }
.cb-sess-mitem:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.cb-sess-mitem:disabled { opacity: .38; cursor: default; }
.cb-sess-mitem-confirm { color: var(--dsw-alias-brand-primary); font-weight: 600; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.cb-sess-mitem-confirm:hover:not(:disabled) { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); }

.cb-sess-btn:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.cb-aside-err { flex: none; font-size: 11px; line-height: 1.6; color: var(--dsw-alias-state-error-primary); }
/*
 * 聊天记录区（2026-11-18 新增）：
 * 占满剩余高度、可滚动，消息气泡区分 user / assistant。
 */
.cb-chat {
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 8px;
  padding: 2px 2px 4px;
}
.cb-chat-hint, .cb-chat-empty {
  flex: none; padding: 10px 8px; border-radius: 6px;
  font-size: 11px; line-height: 1.6;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  background: var(--dsw-alias-bg-layer-2);
}
.cb-chat-empty {
  display: flex; align-items: flex-start; gap: 6px;
}
.cb-chat-empty .cb-ic { flex: none; margin-top: 2px; color: var(--dsw-alias-brand-primary); }
.cb-msg { display: flex; flex-direction: column; gap: 2px; }
/* 发送者标签：对话式界面里一眼看清谁说的（2026-11-18） */
.cb-msg-who {
  font-size: 10px; line-height: 1.4; padding: 0 2px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}
.cb-msg-user .cb-msg-who { text-align: right; }
.cb-msg-text {
  padding: 8px 11px;
  border-radius: var(--dsw-radius-sm, 8px);
  font-size: 12px;
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  /* 留一点余量，气泡不顶满，读起来更像对话 */
  max-width: 90%;
  box-sizing: border-box;
}
/*
 * 用户消息：靠右、实心品牌色、反白字（2026-11-18 美化）。
 * 原来是 14% 淡底，在暗色主题下几乎看不出是用户说的，
 * 换成实心后一眼能区分谁说的。
 */
.cb-msg-user { align-items: flex-end; }
.cb-msg-user .cb-msg-text {
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base));
  border-bottom-right-radius: 4px;
}
/* 助手消息：靠左、中性底 */
.cb-msg-ai { align-items: flex-start; }
.cb-msg-ai .cb-msg-text {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  border-bottom-left-radius: 4px;
}
.cb-input-field { flex: 1; min-width: 0; border: 0; background: none; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none; padding: 0; }
.cb-input-field::placeholder { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-input-field:disabled { opacity: .6; }
.cb-send {
  width: 26px;
  height: 26px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base));
  transition: opacity .15s, transform .1s;
  border: 0;
  cursor: pointer;
}
.cb-send:disabled { opacity: .45; cursor: default; }
/* 模型座位：贴输入行左侧，弹出层向上开（输入行在底部，向下会被裁） */
/*
 * 模型座位（2026-11-18 需求1）：
 * 原来 flex: none + max-width 132px —— 名字一长就把技能星标挤到第二行。
 * 改成可收缩：空间够就并排，会话栏被拉窄才让模型名先截断，星标始终不下移。
 */
.cb-model {
  position: relative;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 180px;
}
.cb-model-btn { display: inline-flex; align-items: center; gap: 2px; max-width: 132px; height: 22px; padding: 0 6px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; cursor: pointer; }
.cb-model-btn:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); }
.cb-model-btn[data-open="true"] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.cb-model-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cb-model-caret { flex: none; font-size: 10px; opacity: .6; }
/* 技能按钮（2026-11-18）：复用 .cb-model-btn 的外观，只调间距 */
/*
 * 技能按钮（2026-11-18 第三次）：照抄技能工坊的 .ssPickerButton，
 * 26×26 五角星，透明底，hover 才显背景 —— 和输入框旁那个按钮一致。
 */
/*
 * 技能按钮与面板（2026-11-18 第四次）：照抄技能工坊的
 * .ssPickerButton / .ssPicker / .ssSearch / .ssPickerItem / .ssLink。
 */
.cb-skill { position: relative; display: inline-flex; flex: none; }
/* 按钮：和输入框旁那个五角星同一尺寸与配色 */
.cb-skill-btn {
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  padding: 0;
  color: var(--dsw-alias-label-tertiary);
  background: transparent;
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;
}
.cb-skill-btn:hover, .cb-skill-btn[aria-expanded='true'] {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.cb-skill-btn:disabled { opacity: .45; cursor: default; }

/* 面板：300px、圆角、阴影，和技工坊一致 */
.cb-skill-picker {
  z-index: 1000;
  display: flex;
  overflow: hidden;
  flex-direction: column;
  max-height: min(420px, 60vh);
  border: .5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 12px 32px rgba(0, 0, 0, .2);
}
.cb-skill-head { flex: none; padding: 8px; border-bottom: .5px solid var(--dsw-alias-border-l2); }
.cb-skill-search {
  width: 100%;
  min-width: 0;
  height: 28px;
  border: .5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm, 8px);
  outline: 0;
  padding: 0 9px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  font: inherit;
  font-size: 12px;
  line-height: 26px;
  transition: border-color 120ms ease;
}
.cb-skill-search::placeholder { color: var(--dsw-alias-label-tertiary); }
.cb-skill-search:focus { border-color: var(--dsw-alias-state-business-primary); }
.cb-skill-list { min-height: 0; flex: 1; overflow-y: auto; margin: 0; padding: 4px; list-style: none; }
.cb-skill-item {
  display: grid;
  width: 100%;
  gap: 1px;
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  padding: 6px 8px;
  color: var(--dsw-alias-label-primary);
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.cb-skill-item:hover, .cb-skill-item:focus-visible {
  background: var(--dsw-alias-interactive-bg-hover);
  outline: none;
}
.cb-skill-item strong { font-size: 13px; font-weight: 500; }
.cb-skill-item small {
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cb-skill-note {
  margin: 0;
  padding: 14px 12px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
}
.wbg-expand-all { margin-left: auto; margin-right: 6px; padding: 2px 7px; font-size: 11px; border-radius: 4px; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.wbg-expand-all:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.wbg-console-entry { display: flex; align-items: center; gap: 6px; width: calc(100% - 12px); margin: 4px 6px 8px; padding: 7px 10px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); cursor: pointer; font-size: 12px; font-weight: 600; text-align: left; }
.wbg-console-entry:hover, .wbg-console-entry[data-active='true'] { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-hover); }
.wbg-console-entry-t { flex: 1; }
.wbg-console-entry-s { font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
.wb-tab-group { display: inline-flex; align-items: center; gap: 1px; padding: 0; border-radius: 8px; }
.wb-sw-sub { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); opacity: .55; cursor: pointer; transition: opacity .14s ease, color .14s ease, background .14s ease, border-color .14s ease; }
.wb-tab-group:hover .wb-sw-sub, .wb-tab-group[data-active='true'] .wb-sw-sub { opacity: .88; }
.wb-sw-sub:hover { opacity: 1; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.wb-sw-sub[data-active='true'] { opacity: 1; color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.wb-ic-sm { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.wbg-console-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.wbg-console-top-l, .wbg-console-top-r { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wbg-console-top-title { font-size: 15px; font-weight: 700; color: var(--dsw-alias-label-primary); }
.wbg-console-seg { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
.wbg-console-seg-btn { padding: 4px 11px; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; transition: background .14s ease, color .14s ease; }
.wbg-console-seg-btn:hover { color: var(--dsw-alias-label-primary); }
.wbg-console-seg-btn.is-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .14); }
.wbg-console-back { padding: 4px 10px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; }
.wbg-console-back:hover { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-hover); }
/* 素材区就地删除确认条 */
.vp-inline-del { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 5px 8px; margin: 2px 4px 4px; border-radius: 6px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 10%, var(--dsw-alias-bg-layer-1)); font-size: 11.5px; }
.vp-inline-del-t { flex: 1 1 auto; min-width: 0; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vp-inline-del-go { padding: 2px 8px; border: 1px solid var(--dsw-alias-state-error-primary, #e5484d); border-radius: 4px; background: var(--dsw-alias-state-error-primary, #e5484d); color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base)); font: inherit; font-size: 11px; cursor: pointer; }
.vp-inline-del-x { padding: 2px 7px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 4px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; cursor: pointer; }
.vp-inline-del-x:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
/* 写作区核心固定设定（定位/大纲）区分色 */
.wbg-set-core { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); border-left: 2px solid var(--dsw-alias-brand-primary); }
.wbg-set-core .wbg-set-ic { color: var(--dsw-alias-brand-primary); }
.wbg-core-tag { margin-left: 5px; padding: 0 4px; border-radius: 4px; font-size: 10px; font-weight: 500; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); vertical-align: middle; }
/* 人物定位色标小标签与顶部下拉框 */
.wbg-role-tag { display: inline-flex; align-items: center; margin-left: 5px; padding: 0 5px; height: 16px; border-radius: 4px; font-size: 10px; font-weight: 500; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); vertical-align: middle; }
.wbg-role-tag-lg { height: 20px; padding: 0 7px; font-size: 11px; margin-left: 8px; }
.wbg-role-tag[data-role='主角'] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); color: var(--dsw-alias-brand-primary); }
.wbg-role-tag[data-role='重要配角'] { background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #30a46c) 15%, transparent); color: var(--dsw-alias-state-success-primary, #30a46c); }
.wbg-role-tag[data-role='反派'] { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 15%, transparent); color: var(--dsw-alias-state-error-primary, #e5484d); }
.wbg-role-tag[data-role='配角'] { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f5a623) 14%, transparent); color: var(--dsw-alias-state-warn-primary, #f5a623); }
.wbg-role-picker { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.wbg-role-picker-k { font-size: 11.5px; }
.wbg-role-select { height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer; }
/* 控制台「技能管理」板块 */
.wbg-dskills { display: flex; flex-direction: column; gap: 12px; }
.wbg-dskills-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wbg-dskills-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
.wbg-dskill-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 6px; }
.wbg-dskill-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.wbg-dskill-top strong { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.wbg-dskill-path { font-size: 10.5px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
.wbg-dskill-acts { display: flex; align-items: center; gap: 4px; flex: none; }
.wbg-dskill-del { padding: 2px 7px; border-radius: 4px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 45%, transparent); background: transparent; color: var(--dsw-alias-state-error-primary, #e5484d); font: inherit; font-size: 11px; cursor: pointer; }
.wbg-dskill-del:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e5484d) 14%, transparent); }
.wbg-dskill-desc { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.45; }
.wbg-dskill-meta { display: flex; flex-wrap: wrap; gap: 6px; }
.wbg-dskill-tag { font-size: 10.5px; padding: 1px 6px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.wbg-dskill-tag.is-mounted { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent); color: var(--dsw-alias-brand-primary); }
.wbg-dskill-routed { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding-top: 4px; border-top: 1px dashed var(--dsw-alias-border-l1); }
.wbg-dskill-routed-k { font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-dskill-routed-chip { font-size: 11px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; padding: 1px 6px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #30a46c) 12%, transparent); color: var(--dsw-alias-state-success-primary, #30a46c); }
.wbg-exp-wrap { flex: 1; min-height: 0; display: grid; grid-template-columns: 240px 1fr; gap: 14px; }
@media (max-width: 820px) { .wbg-exp-wrap { grid-template-columns: 1fr; } }
.wbg-exp-list { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); display: flex; flex-direction: column; overflow: hidden; }
.wbg-exp-list-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); font-size: 13px; font-weight: 700; }
.wbg-exp-items { display: flex; flex-direction: column; gap: 6px; padding: 8px; overflow-y: auto; }
.wbg-exp-item { text-align: left; padding: 9px 10px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; display: flex; flex-direction: column; gap: 4px; }
.wbg-exp-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.wbg-exp-item[data-active='true'] { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-hover); }
.wbg-exp-item-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 13px; }
.wbg-exp-kind { font-size: 10px; padding: 1px 6px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-label-secondary) 16%, transparent); color: var(--dsw-alias-label-secondary); }
.wbg-exp-kind.is-lead { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent); color: var(--dsw-alias-state-success-primary); }
.wbg-exp-item-role { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbg-exp-detail { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow-y: auto; }
.wbg-exp-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.wbg-exp-field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.wbg-exp-input { padding: 6px 10px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.15)); color: var(--dsw-alias-label-primary); font-size: 13px; }
.wbg-exp-path { padding: 6px 10px; border-radius: 6px; background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.15)); font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-x: auto; }
.wbg-exp-skills-box { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.12)); min-height: 36px; align-items: center; }
.wbg-exp-tag { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 50%; font-size: 12px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 15%, transparent); color: var(--dsw-alias-label-primary); }
.wbg-exp-tag-x { border: none; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; padding: 0 2px; font-size: 13px; }
.wbg-exp-tag-x:hover { color: var(--dsw-alias-state-error-primary); }
.wbg-exp-avail { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.wbg-exp-addskill { display: flex; gap: 8px; align-items: center; }
.wbg-exp-addskill .wbg-exp-input { flex: 1; }
.wbg-exp-muted { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.wbg-exp-prompt-field { flex: 1; min-height: 220px; }
.wbg-exp-textarea { flex: 1; min-height: 240px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.18)); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.6; resize: vertical; }
.wbg-exp-foot { display: flex; align-items: center; gap: 10px; }
.wbg-exp-sec { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.12)); display: flex; flex-direction: column; gap: 8px; }
.wbg-exp-sec-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 700; color: var(--dsw-alias-label-primary); }
.wbg-exp-groups { display: flex; flex-direction: column; gap: 8px; }
.wbg-exp-group { display: flex; flex-direction: column; gap: 5px; }
.wbg-exp-group-t { font-size: 11px; color: var(--dsw-alias-label-secondary); font-weight: 600; }
.wbg-exp-tools-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
@media (max-width: 900px) { .wbg-exp-tools-grid { grid-template-columns: 1fr; } }
.wbg-exp-tool { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; cursor: pointer; font-size: 12px; }
.wbg-exp-tool.is-on { border-color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 8%, transparent); }
.wbg-exp-tool-info { display: flex; flex-direction: column; gap: 2px; }
.wbg-exp-tool-info span { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.wbg-exp-del { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent); }
.wbg-console-select { padding: 4px 10px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12px; }
.wbg-console-grid { display: grid; grid-template-columns: 1fr 1.15fr; gap: 12px; }
@media (max-width: 980px) { .wbg-console-grid { grid-template-columns: 1fr; } }
.wbg-cpanel { border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 75%, transparent); border-radius: 8px; padding: 14px 16px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 55%, transparent); display: flex; flex-direction: column; gap: 12px; }
.wbg-cpanel-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wbg-cpanel-hl { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.wbg-cpanel-title { font-size: 13px; font-weight: 700; }
.wbg-cpanel-stat { font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-cpanel-badges { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.wbg-cpill { font-size: 11px; padding: 3px 9px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.wbg-skill-chip { display: inline-flex; align-items: stretch; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; overflow: hidden; }
.wbg-skill-chip.is-on { border-color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
.wbg-skill-chip-main { border: none; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; padding: 4px 9px; cursor: pointer; }
.wbg-skill-chip.is-on .wbg-skill-chip-main { color: var(--dsw-alias-state-success-primary); font-weight: 600; }
.wbg-skill-chip-prev { border: none; border-left: 1px solid var(--dsw-alias-border-l2); background: color-mix(in srgb, var(--dsw-alias-label-secondary) 8%, transparent); color: var(--dsw-alias-label-secondary); font-size: 11px; padding: 4px 7px; cursor: pointer; }
.wbg-skill-chip-prev:hover, .wbg-skill-chip-prev.is-open { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent); }
.wbg-restart-banner { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 6px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); color: var(--dsw-alias-state-warn-primary); font-size: 12px; }
.wbg-restart-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); flex: 0 0 auto; }
.wbg-skill-preview { border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; margin-top: 4px; }
.wbg-skill-preview-h { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2); font-size: 12px; }
.wbg-skill-preview-h code { font-size: 11px; color: var(--dsw-alias-label-secondary); margin-right: auto; }
.wbg-exp-tool-top { display: flex; align-items: center; gap: 6px; }
.wbg-exp-pending { margin-left: auto; flex: none; font-size: 10px; padding: 1px 6px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 16%, transparent); color: var(--dsw-alias-state-warn-primary); }
.wbg-skill-preview-body { margin: 0; padding: 12px 14px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-primary); }
.wbg-cpill.is-active { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.wbg-cpill.is-run { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); }
.wbg-crefresh { font-size: 11px; padding: 2px 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.wbg-crefresh:hover { color: var(--dsw-alias-label-primary); }
.wbg-net-canvas { position: relative; display: flex; flex-direction: column; gap: 26px; }
.wbg-net-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; overflow: visible; }
.wbg-net-link { fill: none; stroke-linecap: round; }
.wbg-net-link.is-idle { stroke: color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); stroke-width: 1.5; }
.wbg-net-link.is-active { stroke: var(--dsw-alias-state-success-primary); stroke-width: 2.2; stroke-dasharray: 6 5; animation: wbg-link-flow 1s linear infinite; }
.wbg-net-link-dot { fill: var(--dsw-alias-state-success-primary); }
.wbg-net-link-tag { position: absolute; transform: translate(-50%, -50%); z-index: 3; pointer-events: none; padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); white-space: nowrap; }
.wbg-net-lead { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.15)); display: flex; flex-direction: column; gap: 4px; position: relative; z-index: 2; overflow: hidden; transition: border-color .18s ease, box-shadow .18s ease, background .18s ease, opacity .18s ease; }
.wbg-net-children { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; position: relative; z-index: 2; }
.wbg-net-node { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 8px 10px; background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.12)); display: flex; flex-direction: column; gap: 4px; position: relative; z-index: 2; overflow: hidden; transition: border-color .18s ease, box-shadow .18s ease, background .18s ease, opacity .18s ease; }
.wbg-net-row { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.wbg-net-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-label-secondary); flex: 0 0 auto; }
.wbg-net-tag { margin-left: auto; font-size: 10px; padding: 1px 6px; border-radius: 4px; background: rgba(127,127,127,.15); color: var(--dsw-alias-label-secondary); }
.wbg-net-meta { font-size: 11px; color: var(--dsw-alias-label-secondary); line-height: 1.4; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.wbg-net-lead[data-created='false'], .wbg-net-node[data-status='unstarted'] { opacity: .68; border-style: dashed; }
.wbg-net-lead[data-activated='true'] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 72%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-1)); box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent), 0 4px 14px color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); }
.wbg-net-node[data-activated='true'] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-1)); }
.wbg-net-node[data-comm='true'] { border-color: var(--dsw-alias-state-success-primary); box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-success-primary) 28%, transparent); }
.wbg-net-lead[data-activated='true'] .wbg-net-dot, .wbg-net-node[data-activated='true'] .wbg-net-dot { background: var(--dsw-alias-brand-primary); box-shadow: 0 0 6px color-mix(in srgb, var(--dsw-alias-brand-primary) 65%, transparent); }
.wbg-net-lead[data-activated='true'] .wbg-net-tag, .wbg-net-node[data-activated='true'] .wbg-net-tag { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); }
.wbg-net-lead[data-run='true'], .wbg-net-node[data-status='running'] { border-color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, var(--dsw-alias-bg-layer-1)); box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-success-primary) 32%, transparent); }
.wbg-net-lead[data-run='true']::after, .wbg-net-node[data-status='running']::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(110deg, transparent 20%, color-mix(in srgb, var(--dsw-alias-state-success-primary) 22%, transparent) 48%, transparent 76%); background-size: 220% 100%; animation: wbg-flow 1.6s linear infinite; }
.wbg-net-lead[data-run='true'] .wbg-net-dot, .wbg-net-node[data-status='running'] .wbg-net-dot { background: var(--dsw-alias-state-success-primary); box-shadow: 0 0 8px var(--dsw-alias-state-success-primary); }
.wbg-net-lead[data-run='true'] .wbg-net-tag, .wbg-net-node[data-status='running'] .wbg-net-tag { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent); }
@keyframes wbg-flow { 0% { background-position: 180% 0; } 100% { background-position: -80% 0; } }
@keyframes wbg-link-flow { 0% { stroke-dashoffset: 22; } 100% { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .wbg-net-lead[data-run='true']::after, .wbg-net-node[data-status='running']::after, .wbg-net-link.is-active { animation: none; } }
.wbg-cevents { min-height: 0; }
.wbg-cevents.is-collapsed { padding: 10px 14px; gap: 0; }
.wbg-cevents-empty { font-size: 12px; color: var(--dsw-alias-label-secondary); text-align: center; padding: 24px 12px; }
.wbg-cevents-list { display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; }
.wbg-cevent-row { display: flex; align-items: baseline; gap: 8px; font-size: 12px; padding: 6px 8px; border-radius: 6px; background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,.12)); }
.wbg-cevent-kind { font-size: 10px; padding: 1px 5px; border-radius: 4px; background: rgba(127,127,127,.18); flex: 0 0 auto; }
.wbg-cevent-row[data-kind='delegate'] .wbg-cevent-kind { color: var(--dsw-alias-brand-primary); }
.wbg-cevent-row[data-kind='report'] .wbg-cevent-kind { color: var(--dsw-alias-state-success-primary); }
.wbg-cevent-agent { font-size: 12px; flex: 0 0 auto; }
.wbg-cevent-txt { color: var(--dsw-alias-label-secondary); word-break: break-word; }
.wbg-console-empty { padding: 48px 20px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.wbg-console { flex: 1; min-width: 0; overflow-y: auto; padding: 18px 22px; display: flex; flex-direction: column; gap: 14px; }
.wbg-console-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.wbg-console-title { margin: 0 0 4px; font-size: 17px; }
.wbg-console-sub { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.wbg-console-list { display: flex; flex-direction: column; gap: 10px; }
.wbg-step-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 12px 14px; background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
.wbg-step-card[data-done='true'] { border-color: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
.wbg-step-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wbg-step-num { font-size: 11px; font-weight: 700; padding: 2px 6px; border-radius: 4px; background: var(--dsw-alias-bg-layer-3, rgba(127,127,127,.15)); }
.wbg-step-name { font-size: 14px; }
.wbg-step-target { font-size: 11px; color: var(--dsw-alias-label-secondary); font-family: monospace; }
.wbg-step-badge { margin-left: auto; font-size: 11px; padding: 2px 6px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 15%, transparent); color: var(--dsw-alias-state-success-primary); }
.wbg-step-badge-empty { background: rgba(127,127,127,.15); color: var(--dsw-alias-label-secondary); }
.wbg-step-confirm { font-size: 11px; padding: 2px 8px; border-radius: 4px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.wbg-step-confirm.is-on { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.wbg-step-desc { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.wbg-step-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.wbg-step-btn { font-size: 12px; padding: 5px 10px; }
.cb-skill-foot { flex: none; padding: 6px 10px; border-top: .5px solid var(--dsw-alias-border-l2); }
.cb-skill-link {
  border: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  padding: 0 2px;
  color: var(--dsw-alias-state-business-primary);
  background: transparent;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.cb-skill-link:hover { text-decoration: underline; }

.cb-model-menu { position: absolute; right: 0; left: auto; bottom: calc(100% + 8px); z-index: 60; width: 288px; max-height: 340px; overflow-y: auto; padding: 6px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); box-shadow: 0 12px 34px rgba(0, 0, 0, .3); }
.cb-model-menu::-webkit-scrollbar { width: 7px; }
.cb-model-menu::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2); border-radius: 4px; }
.cb-model-group { padding: 4px 0; }
.cb-model-group + .cb-model-group { border-top: 1px solid var(--dsw-alias-border-l1); margin-top: 2px; }
.cb-model-gh { padding: 8px 8px 6px; font-size: 10px; font-weight: 600; letter-spacing: .04em; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-model-item { display: block; width: 100%; box-sizing: border-box; text-align: left; padding: 8px 8px; border: 0; border-radius: 6px; background: none; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 1.5; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cb-model-item:hover { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary); }
.cb-model-empty { padding: 12px 8px; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
/* 全工作台统一 4px 极细透明轨道滚动条（2026-11-26：去掉冲突的 scrollbar-width:thin，平时极淡、hover 浮现） */
.cb-chat::-webkit-scrollbar,
.cb-outline-body::-webkit-scrollbar,
.cb-skill-list::-webkit-scrollbar,
.cb-model-menu::-webkit-scrollbar,
.vp-treelist::-webkit-scrollbar,
.vp-toc-list::-webkit-scrollbar,
.vp-read::-webkit-scrollbar,
.dn-edit-surface::-webkit-scrollbar,
.cb-editor-surface::-webkit-scrollbar,
.wbg-editor-surface::-webkit-scrollbar,
.cb-prose::-webkit-scrollbar,
.wbg-prose::-webkit-scrollbar,
.wbg-scroll::-webkit-scrollbar,
.tb-scroll::-webkit-scrollbar,
.vpb-menu::-webkit-scrollbar,
.vp-movelist::-webkit-scrollbar,
.vp-resultlist::-webkit-scrollbar { width: 4px; height: 4px; }
.cb-chat::-webkit-scrollbar-track,
.cb-outline-body::-webkit-scrollbar-track,
.cb-skill-list::-webkit-scrollbar-track,
.cb-model-menu::-webkit-scrollbar-track,
.vp-treelist::-webkit-scrollbar-track,
.vp-toc-list::-webkit-scrollbar-track,
.vp-read::-webkit-scrollbar-track,
.dn-edit-surface::-webkit-scrollbar-track,
.cb-editor-surface::-webkit-scrollbar-track,
.wbg-editor-surface::-webkit-scrollbar-track,
.cb-prose::-webkit-scrollbar-track,
.wbg-prose::-webkit-scrollbar-track,
.wbg-scroll::-webkit-scrollbar-track,
.tb-scroll::-webkit-scrollbar-track,
.vpb-menu::-webkit-scrollbar-track,
.vp-movelist::-webkit-scrollbar-track,
.vp-resultlist::-webkit-scrollbar-track { background: transparent; }
.cb-chat::-webkit-scrollbar-thumb,
.cb-outline-body::-webkit-scrollbar-thumb,
.cb-skill-list::-webkit-scrollbar-thumb,
.cb-model-menu::-webkit-scrollbar-thumb,
.vp-treelist::-webkit-scrollbar-thumb,
.vp-toc-list::-webkit-scrollbar-thumb,
.vp-read::-webkit-scrollbar-thumb,
.dn-edit-surface::-webkit-scrollbar-thumb,
.cb-editor-surface::-webkit-scrollbar-thumb,
.wbg-editor-surface::-webkit-scrollbar-thumb,
.cb-prose::-webkit-scrollbar-thumb,
.wbg-prose::-webkit-scrollbar-thumb,
.wbg-scroll::-webkit-scrollbar-thumb,
.tb-scroll::-webkit-scrollbar-thumb,
.vpb-menu::-webkit-scrollbar-thumb,
.vp-movelist::-webkit-scrollbar-thumb,
.vp-resultlist::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-border-l2) 40%, transparent); border-radius: 4px; }
.cb-chat:hover::-webkit-scrollbar-thumb,
.cb-outline-body:hover::-webkit-scrollbar-thumb,
.cb-skill-list:hover::-webkit-scrollbar-thumb,
.cb-model-menu:hover::-webkit-scrollbar-thumb,
.vp-treelist:hover::-webkit-scrollbar-thumb,
.vp-toc-list:hover::-webkit-scrollbar-thumb,
.vp-read:hover::-webkit-scrollbar-thumb,
.dn-edit-surface:hover::-webkit-scrollbar-thumb,
.cb-editor-surface:hover::-webkit-scrollbar-thumb,
.wbg-editor-surface:hover::-webkit-scrollbar-thumb,
.cb-prose:hover::-webkit-scrollbar-thumb,
.wbg-prose:hover::-webkit-scrollbar-thumb,
.wbg-scroll:hover::-webkit-scrollbar-thumb,
.tb-scroll:hover::-webkit-scrollbar-thumb,
.vpb-menu:hover::-webkit-scrollbar-thumb,
.vp-movelist:hover::-webkit-scrollbar-thumb,
.vp-resultlist:hover::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-border-l2) 85%, transparent); }
.cb-chat::-webkit-scrollbar-thumb:hover,
.cb-outline-body::-webkit-scrollbar-thumb:hover,
.cb-skill-list::-webkit-scrollbar-thumb:hover,
.cb-model-menu::-webkit-scrollbar-thumb:hover,
.vp-treelist::-webkit-scrollbar-thumb:hover,
.vp-toc-list::-webkit-scrollbar-thumb:hover,
.vp-read::-webkit-scrollbar-thumb:hover,
.dn-edit-surface::-webkit-scrollbar-thumb:hover,
.cb-editor-surface::-webkit-scrollbar-thumb:hover,
.wbg-editor-surface::-webkit-scrollbar-thumb:hover,
.cb-prose::-webkit-scrollbar-thumb:hover,
.wbg-prose::-webkit-scrollbar-thumb:hover,
.wbg-scroll::-webkit-scrollbar-thumb:hover,
.tb-scroll::-webkit-scrollbar-thumb:hover,
.vpb-menu::-webkit-scrollbar-thumb:hover,
.vp-movelist::-webkit-scrollbar-thumb:hover,
.vp-resultlist::-webkit-scrollbar-thumb:hover { background: var(--dsw-alias-label-tertiary, var(--dsw-alias-border-l2)); }

/* ══ [Round 3 · 2026-11-27] UI / 布局 / 样式精细优化 ═════════════════════ */

/* 1. 顶栏紧凑横向胶囊（1B）：压缩高度至 ~50px，三区色相分明 */
.wb-header {
  flex: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  align-items: center;
  padding: 8px 16px;
  gap: 10px;
  min-height: 50px;
  box-sizing: border-box;
}
.wb-switch { display: flex; flex: none; align-items: center; gap: 6px; }
.wb-sw {
  flex-direction: row;
  align-items: center;
  gap: 7px;
  min-width: 0;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid transparent;
  background: transparent;
  transition: background .14s ease, border-color .14s ease, color .14s ease;
}
.wb-sw[data-board="write"] { --wb-accent: var(--dsw-alias-state-done-primary, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary))); }
.wb-sw-icon {
  width: 17px;
  height: 17px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--wb-accent);
  stroke-width: 1.85;
}
.wb-sw-label {
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  color: var(--dsw-alias-label-secondary);
}
.wb-sw:hover {
  background: color-mix(in srgb, var(--wb-accent) 10%, transparent);
  border-color: color-mix(in srgb, var(--wb-accent) 24%, transparent);
}
.wb-sw:hover .wb-sw-icon {
  background: transparent;
  border-color: transparent;
  color: var(--wb-accent);
}
.wb-sw:hover .wb-sw-label {
  color: var(--dsw-alias-label-primary);
}
.wb-sw[data-active="true"] {
  background: color-mix(in srgb, var(--wb-accent) 15%, var(--dsw-alias-bg-layer-1));
  border-color: color-mix(in srgb, var(--wb-accent) 42%, transparent);
}
.wb-sw[data-active="true"] .wb-sw-icon {
  background: transparent;
  border-color: transparent;
  color: var(--wb-accent);
}
.wb-sw[data-active="true"] .wb-sw-label {
  color: var(--wb-accent);
  font-weight: 650;
}
.wb-sw:focus-visible { outline: 2px solid var(--wb-accent); outline-offset: 1px; }
.wb-sw:focus-visible .wb-sw-icon { outline-offset: 2px; outline: none; }

/* 写作区文档标题色标同步顶栏「写作区」语义色 */
.wbg-doc-title::before { background: var(--dsw-alias-state-done-primary, var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary))); }

/* 2. 阅读工具条极简底线（2B）：无外框，左右两端分置，历史菜单右对齐防裁切 */
.vpb-bar,
.cb-doc > .vpb-bar,
.wbg-doc > .vpb-bar {
  width: 100%;
  margin-top: 0;
  margin-bottom: 8px;
  padding: 2px 0 8px;
  border: 0;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  border-radius: 0;
  background: transparent;
  gap: 2px 6px;
}
.vpb-spacer { flex: 1 1 auto; min-width: 8px; }
.vpb-drop[data-align="right"] .vpb-menu { left: auto; right: 0; }

/* 3. 素材区视觉统一：去双竖线、标题升级 3C、底栏左对齐、目录头对齐 */
.vp-tree {
  min-height: 0;
  scrollbar-gutter: stable;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  overflow: visible;
  border: 0;
  border-radius: 0;
  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-1));
  padding: 0;
  position: relative;
  border-right: 0;
}
.vp-tree.vp-tree-fold { padding: 0; overflow: hidden; border-right: 1px solid var(--dsw-alias-border-l1); }
.vp-dochead {
  display: flex;
  align-items: center;
  padding-bottom: 8px;
  border-bottom: 0;
  padding: 4px 0 4px;
  gap: 10px;
}
.vp-doctitle {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 23px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -.01em;
  padding: 2px 6px 2px 0;
}
.vp-doctitle::before {
  content: "";
  flex: none;
  width: 4px;
  height: 22px;
  border-radius: 4px;
  background: var(--dsw-alias-brand-primary);
}
.vp-titleinput {
  flex: 0 1 70%;
  min-width: 140px;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  outline: none;
  font-size: 23px;
  font-weight: 700;
  line-height: 1.35;
  padding: 2px 6px 4px;
  border: 0;
  border-bottom: 2px solid var(--dsw-alias-brand-primary);
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 60%, transparent);
}
.vp-docfoot {
  box-sizing: border-box;
  flex: none;
  height: 38px;
  display: flex;
  align-items: center;
  gap: 16px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  padding: 0 24px;
}
.vp-toc-head {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  height: 32px;
  box-sizing: border-box;
  padding: 0 10px 0 12px;
  margin-bottom: 4px;
  gap: 6px;
}
.vp-toc-title {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0;
  color: var(--dsw-alias-label-primary);
  flex: 0 1 auto;
}
.vp-toc-collapse { margin-left: auto; }

/* 4. 文案区 / 写作区正文右侧滚动条留白 + 空态宽容度 + 写作区底栏裁切修复 */
.cb-editor-surface,
.cb-prose,
.wbg-editor-surface,
.wbg-prose {
  padding-right: 18px;
  box-sizing: border-box;
}
.cb-empty-sub { font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); max-width: 380px; }
.wbg-doc-foot { padding: 0; box-sizing: border-box; overflow: hidden; }
.wbg-doc-foot > span { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbg-foot-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  white-space: nowrap;
}

/* 5. 左栏细节统一：写作区章缩进修正、去多余横线、搜索清除键、折叠按钮等高 */
.wbg-ch { padding: 6px 8px 6px 26px; }
.wbg-head { border-bottom: 0; padding: 4px 12px 2px; margin-bottom: 0; }
.wb-search-clear {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  cursor: pointer;
  transition: background .12s ease, color .12s ease;
}
.wb-search-clear:hover {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}
.vp-searchrow .cb-fold,
.cb-searchrow .cb-fold,
.wbg-searchrow .cb-fold {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

/* 6. 右栏「目录 + 助手」上下拖拽分隔 + 空目录自动紧凑 */
.cb-outline { max-height: 65%; }
.cb-outline[data-empty="true"] { flex: 0 0 auto; height: auto; max-height: none; }
.cb-outline[data-empty="true"] .cb-outline-empty {
  flex: none;
  padding: 10px 12px 12px;
  justify-content: flex-start;
  text-align: left;
}
.cb-aside[data-chat-folded="true"] .cb-outline { flex: 1 1 0; height: auto; max-height: none; }
.cb-aside-sep-drag {
  position: relative;
  height: 6px;
  margin: -2px 0;
  background: transparent;
  cursor: row-resize;
  z-index: 4;
}
.cb-aside-sep-drag::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 2px;
  height: 1px;
  background: var(--dsw-alias-border-l1);
  transition: height .12s ease, background .12s ease;
}
.cb-aside-sep-drag:hover::after {
  height: 2px;
  background: var(--dsw-alias-brand-primary);
}
body.dsh-resizing-y,
body.dsh-resizing-y * {
  transition: none !important;
  user-select: none !important;
  cursor: row-resize !important;
}

/* 7. 助手输入区一体化 Composer（去双层套框）+ 助手气泡轻量 Markdown 排版 */
.cb-input {
  flex-direction: column;
  flex-wrap: nowrap;
  align-items: stretch;
  gap: 6px;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color .14s ease;
}
.cb-input:focus-within { border-color: var(--dsw-alias-brand-primary); }
.cb-input-area {
  width: 100%;
  min-height: 38px;
  max-height: 120px;
  box-sizing: border-box;
  resize: none;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.55;
  outline: none;
  padding: 0;
  overflow-y: auto;
}
.cb-input-area::placeholder { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-input-area:disabled { opacity: .6; }
.cb-input-area::-webkit-scrollbar { width: 4px; height: 4px; }
.cb-input-area::-webkit-scrollbar-track { background: transparent; }
.cb-input-area::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-border-l2) 50%, transparent); border-radius: 4px; }
.cb-input-bar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  padding-top: 2px;
}
.cb-input-tools {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1 1 auto;
}
.cb-input-bar .cb-model { position: static; flex: 0 1 auto; min-width: 0; max-width: 170px; }
.cb-input-bar .cb-model-btn { max-width: 100%; }
.cb-input-bar .cb-model-menu {
  right: 0;
  left: auto;
  bottom: calc(100% + 10px);
  width: 256px;
  max-width: calc(100vw - 32px);
}
.cb-msg-md { white-space: normal; }
.cb-msg-md .v-p { margin: 0 0 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.cb-msg-md .v-p:last-child { margin-bottom: 0; }
.cb-msg-md .v-h { margin: 8px 0 4px; font-size: 12.5px; font-weight: 650; line-height: 1.45; border-bottom: 0; padding-bottom: 0; }
.cb-msg-md .v-h:first-child { margin-top: 0; }
.cb-msg-md .v-list { margin: 4px 0 6px; padding-left: 18px; }
.cb-msg-md .v-list:last-child { margin-bottom: 0; }
.cb-msg-md .v-list li { margin: 2px 0; }
.cb-msg-md .v-quote {
  margin: 4px 0;
  padding: 4px 8px;
  border-left: 2px solid var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-1);
  border-radius: 0 4px 4px 0;
  color: var(--dsw-alias-label-secondary);
}
.cb-msg-md .v-pre {
  margin: 6px 0;
  padding: 8px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  font-size: 11.5px;
  line-height: 1.5;
  overflow-x: auto;
}
.cb-msg-md .v-code {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-1);
  font-size: 11.5px;
}
.cb-msg-md .v-hr { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 8px 0; }

/* 8. H1–H6 相邻级别语义色错开（解决当前主题下 H1 与 H2 同绿撞色） */
.md-line[data-kind="h2"], .md-read-h2, .dn-reader .vp-read .v-h2, .md-ctx-hbtn[data-h="2"] {
  color: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary));
}
.md-line[data-kind="h3"], .md-read-h3, .dn-reader .vp-read .v-h3, .md-ctx-hbtn[data-h="3"] {
  color: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary));
}
.md-line[data-kind="h4"], .md-read-h4, .dn-reader .vp-read .v-h4, .md-ctx-hbtn[data-h="4"] {
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary)));
}
/* ── 助手增强样式（2026-11-27：思考气泡 / 快捷指令 / 一键回流 / @引用） ── */
.cb-thinking-box { display: flex; flex-direction: column; gap: 5px; }
.cb-thinking-row { display: flex; align-items: center; gap: 7px; }
.cb-thinking-dots { display: inline-flex; align-items: center; gap: 3px; }
.cb-thinking-dots i { display: block; width: 5px; height: 5px; border-radius: 50%; background: var(--dsw-alias-brand-primary); animation: cb-pulse 1.2s infinite ease-in-out; }
.cb-thinking-dots i:nth-child(2) { animation-delay: .2s; }
.cb-thinking-dots i:nth-child(3) { animation-delay: .4s; }
@keyframes cb-pulse { 0%, 80%, 100% { opacity: .28; transform: scale(.85); } 40% { opacity: 1; transform: scale(1); } }
.cb-thinking-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.cb-thinking-reason { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); border-left: 2px solid var(--dsw-alias-border-l2); padding-left: 7px; max-height: 66px; overflow: hidden; }
.cb-msg-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; opacity: .78; transition: opacity .12s ease; }
.cb-msg:hover .cb-msg-actions { opacity: 1; }
.cb-msg-act { height: 20px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 10.5px; cursor: pointer; }
.cb-msg-act:hover { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.cb-ptool { position: static; display: inline-flex; flex: none; }
.cb-ptool-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
}
.cb-ptool-btn:hover:not(:disabled), .cb-ptool-btn[aria-expanded='true'] {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.cb-ptool-btn:disabled { opacity: .45; cursor: default; }
.cb-ptool-menu {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(100% + 10px);
  z-index: 80;
  max-width: 100%;
  box-sizing: border-box;
  max-height: min(300px, calc(100vh - 160px));
  overflow-y: auto;
  padding: 4px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  box-shadow: 0 10px 28px rgba(0, 0, 0, .28);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cb-ptool-item {
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cb-ptool-item:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.cb-ptool-item:disabled { opacity: .45; cursor: default; }
.cb-ptool-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
.cb-ptool-item strong { font-size: 12.5px; font-weight: 500; }
.cb-ptool-skill { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; padding: 1px 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.md-ctxmenu-img { min-width: 132px; }
.md-ctx-danger { color: var(--dsw-alias-state-error-primary, #e5484d); }
.md-img { cursor: zoom-in; }
.md-lightbox { position: fixed; inset: 0; z-index: 980; background: rgba(0, 0, 0, .78); display: flex; align-items: center; justify-content: center; padding: 24px; }
.md-lightbox-img { max-width: min(92vw, 1280px); max-height: 90vh; object-fit: contain; border-radius: 8px; box-shadow: 0 18px 48px rgba(0, 0, 0, .55); }
.md-lightbox-close { position: fixed; top: 18px; right: 22px; width: 32px; height: 32px; border: 1px solid rgba(255, 255, 255, .25); border-radius: 8px; background: rgba(0, 0, 0, .45); color: rgba(255, 255, 255, .92); font-size: 20px; line-height: 1; cursor: pointer; }
.md-lightbox-close:hover { background: rgba(255, 255, 255, .18); }
.cb-resultlist, .wbg-resultlist { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 6px; }
.cb-ptool-item small { font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); line-height: 1.35; }
.cb-sess-sec { padding: 4px 8px 2px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-sess-hlist { max-height: 180px; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; }
.cb-sess-mitem-cur { color: var(--dsw-alias-brand-primary); font-weight: 500; }
.cb-sess-htitle { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
.cb-sess-hmeta { flex: none; font-size: 10.5px; opacity: .7; margin-left: 8px; }
.cb-msg-act:disabled { opacity: .4; cursor: default; }
.cb-msg-act:disabled:hover { border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.cb-ctx-bar { display: flex; align-items: center; gap: 6px; margin: 6px 11px 0; padding: 4px 8px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); font-size: 11px; color: var(--dsw-alias-label-secondary); min-width: 0; }
.cb-aside[data-split="false"] .cb-ctx-bar { margin: 6px 0 0; }
.cb-ctx-bar[data-empty="true"] { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.cb-ctx-ic { flex: none; color: var(--dsw-alias-brand-primary); }
.cb-ctx-bar[data-empty="true"] .cb-ctx-ic { color: inherit; opacity: .7; }
.cb-ctx-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cb-ctx-text b { font-weight: 600; color: var(--dsw-alias-label-primary); }
.cb-ctx-dirty { flex: none; padding: 0 5px; border-radius: 4px; font-size: 10px; color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }
.cb-send.cb-stop { background: var(--dsw-alias-state-error-primary, #e5484d); }
.cb-stop-sq { display: block; width: 9px; height: 9px; border-radius: 4px; background: currentColor; }
/* ── 统一确认弹层 ────────────────────────────────────────────────────────── */
.wb-confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, .42);
  backdrop-filter: blur(2px);
}
.wb-confirm-card {
  width: min(380px, calc(100vw - 32px));
  padding: 18px 20px 16px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  box-shadow: 0 14px 36px rgba(0, 0, 0, .36);
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.wb-confirm-msg { display: flex; flex-direction: column; gap: 6px; }
.wb-confirm-title { font-size: 13.5px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.wb-confirm-sub { font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.wb-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.wb-confirm-btn {
  height: 30px;
  padding: 0 14px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.wb-confirm-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.wb-confirm-btn-primary {
  border-color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base));
}
.wb-confirm-btn-primary:hover { filter: brightness(1.08); background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base)); }
.wb-confirm-btn-danger {
  border-color: var(--dsw-alias-state-error-primary, #e5484d);
  background: var(--dsw-alias-state-error-primary, #e5484d);
  color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base));
}
.wb-confirm-btn-danger:hover { filter: brightness(1.08); background: var(--dsw-alias-state-error-primary, #e5484d); color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base)); }
/* ── 2026-11-30 控制台流程门禁 + AGENT 配置页视觉升级 ─────────────────────── */
/* 方案 A：去套娃方框开放式画布 + 四块分色 + flex:none 彻底防压扁裁切 */
.wbg-exp-detail { padding: 18px 20px 0; gap: 18px; }
.wbg-exp-detail::-webkit-scrollbar, .wbg-exp-items::-webkit-scrollbar { width: 4px; height: 4px; }
.wbg-exp-detail::-webkit-scrollbar-track, .wbg-exp-items::-webkit-scrollbar-track { background: transparent; }
.wbg-exp-detail::-webkit-scrollbar-thumb, .wbg-exp-items::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-border-l2) 55%, transparent); border-radius: 4px; }
.wbg-exp-sec { flex: none; padding: 0; border: 0; border-radius: 0; background: transparent; overflow: visible; gap: 10px; --exp-accent: var(--dsw-alias-brand-primary); }
.wbg-exp-sec + .wbg-exp-sec { padding-top: 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.wbg-exp-sec[data-sec="info"] { --exp-accent: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.wbg-exp-sec[data-sec="persona"] { --exp-accent: var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary)); }
.wbg-exp-sec[data-sec="tools"] { --exp-accent: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary)); }
.wbg-exp-sec[data-sec="skills"] { --exp-accent: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
.wbg-exp-sec-h { padding: 0; border: 0; background: transparent; }
.wbg-exp-sec-title { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; letter-spacing: .01em; color: var(--exp-accent); }
.wbg-exp-sec-title::before { content: ""; width: 3px; height: 15px; border-radius: 4px; background: var(--exp-accent); flex: none; }
.wbg-exp-sec-body { padding: 0; display: flex; flex-direction: column; gap: 10px; }
.wbg-exp-input { height: 32px; box-sizing: border-box; }
.wbg-exp-path { height: 32px; box-sizing: border-box; display: flex; align-items: center; border: 1px solid var(--dsw-alias-border-l1); }
.wbg-exp-textarea { flex: none; min-height: 170px; height: 210px; }
.wbg-exp-foot { flex: none; position: sticky; bottom: 0; margin: 2px -20px 0; padding: 12px 20px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); z-index: 6; }
/* 挂载工具（缩小紧凑胶囊，位于技能上方） */
.wbg-exp-tools-compact { display: flex; flex-wrap: wrap; gap: 6px; }
.wbg-exp-tool-mini { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; padding: 3px 9px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.3; cursor: pointer; transition: border-color .14s ease, background .14s ease, color .14s ease; }
.wbg-exp-tool-mini:hover { border-color: var(--exp-accent); color: var(--dsw-alias-label-primary); }
.wbg-exp-tool-mini.is-on { border-color: color-mix(in srgb, var(--exp-accent) 68%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--exp-accent) 12%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); font-weight: 600; }
.wbg-exp-tool-mini input { margin: 0; accent-color: var(--exp-accent); cursor: pointer; }
.wbg-exp-tool-mini-t { white-space: nowrap; }
/* 挂载技能（放大卡片 + 直接展示一句话简介） */
.wbg-skill-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); gap: 8px; }
.wbg-skill-card { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); cursor: pointer; transition: border-color .14s ease, background .14s ease; box-sizing: border-box; }
.wbg-skill-card:hover { border-color: var(--exp-accent); background: var(--dsw-alias-interactive-bg-hover); }
.wbg-skill-card.is-on { border-color: color-mix(in srgb, var(--exp-accent) 70%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--exp-accent) 11%, var(--dsw-alias-bg-layer-1)); }
.wbg-skill-card.is-on .wbg-skill-card-mark { background: var(--exp-accent); }
.wbg-skill-card-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.wbg-skill-card-mark { flex: none; width: 18px; height: 18px; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); }
.wbg-skill-card.is-on .wbg-skill-card-mark { background: var(--dsw-alias-state-success-primary); border-color: transparent; color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base)); }
.wbg-skill-card-name { flex: 1; min-width: 0; font-size: 13px; font-weight: 650; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbg-skill-card-prev { flex: none; padding: 2px 7px; border-radius: 4px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; cursor: pointer; }
.wbg-skill-card-prev:hover, .wbg-skill-card-prev.is-open { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.wbg-skill-card-desc { font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
/* 空流程占位（素材区 / 文案区留空） */
.wbg-flow-empty { flex: 1; min-height: 160px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px 16px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); text-align: center; }
.wbg-flow-empty-t { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.wbg-flow-empty-s { max-width: 340px; font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
/* 写作区五步流程：验收清单 + 锁定态 + 按钮禁用变暗 */
.wbg-step-card[data-locked="true"] { opacity: .68; border-style: dashed; background: var(--dsw-alias-bg-layer-1); }
.wbg-step-checks { display: flex; flex-wrap: wrap; gap: 6px; }
.wbg-step-check { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 4px; font-size: 11px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-step-check.is-ok { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent); color: var(--dsw-alias-state-success-primary); font-weight: 500; }
.wbg-step-lock { font-size: 11px; line-height: 1.5; color: var(--dsw-alias-state-warn-primary); }
.wbg-step-badge-done { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 15%, transparent); color: var(--dsw-alias-state-success-primary); }
.wbg-step-badge-todo { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent); color: var(--dsw-alias-state-warn-primary); }
.wbg-step-badge-lock { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); border: 1px solid var(--dsw-alias-border-l1); }
.wbg-step-badge-reuse { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); }
.wbg-step-badge-opt { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); }
.wbg-step-btn:disabled { opacity: .42; border-color: var(--dsw-alias-border-l1); background: color-mix(in srgb, var(--dsw-alias-bg-base) 78%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); cursor: not-allowed; }
.wbg-step-btn:disabled:hover { background: color-mix(in srgb, var(--dsw-alias-bg-base) 78%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
/* ── 2026-11-30 技能隔离防呆 + 全局导入弹窗样式 ─────────────────────────── */
.wbg-exp-sec-actions { display: inline-flex; align-items: center; gap: 8px; }
.wbg-import-btn { height: 24px; padding: 0 9px; border-radius: 6px; border: 1px solid color-mix(in srgb, var(--exp-accent) 55%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--exp-accent) 12%, var(--dsw-alias-bg-layer-1)); color: var(--exp-accent); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; transition: background .12s ease, border-color .12s ease; }
.wbg-import-btn:hover { background: color-mix(in srgb, var(--exp-accent) 20%, var(--dsw-alias-bg-layer-1)); border-color: var(--exp-accent); }
.wbg-shared-warn { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 10px; border-radius: 6px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-state-warn-primary); font-size: 11.5px; line-height: 1.5; }
.wbg-skill-core-tag { flex: none; padding: 1px 5px; border-radius: 4px; font-size: 10px; font-weight: 600; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); }
.wbg-skill-shared-tag { font-size: 10.5px; line-height: 1.35; padding: 2px 6px; border-radius: 4px; align-self: flex-start; color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }
.wbg-skill-card-rm { flex: none; padding: 2px 6px; border-radius: 4px; border: 1px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font: inherit; font-size: 10.5px; cursor: pointer; }
.wbg-skill-card-rm:hover { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.wbg-skill-empty-slot { padding: 12px 14px; border-radius: 8px; border: 1px dashed var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); font-size: 12px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
.wbg-gskill-modal { width: min(640px, calc(100vw - 32px)); max-height: min(78vh, 660px); padding: 16px 18px; border-radius: var(--dsw-radius-sm, 8px); border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; }
.wbg-gskill-head { display: flex; align-items: center; justify-content: space-between; font-size: 14px; color: var(--dsw-alias-label-primary); }
.wbg-gskill-list { flex: 1; min-height: 160px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding-right: 4px; }
.wbg-gskill-list::-webkit-scrollbar { width: 4px; }
.wbg-gskill-list::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-border-l2) 60%, transparent); border-radius: 4px; }
.wbg-gskill-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 11px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
.wbg-gskill-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.wbg-gskill-top { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--dsw-alias-label-primary); }
.wbg-gskill-grp { font-size: 10px; padding: 1px 6px; border-radius: 4px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); }
.wbg-gskill-desc { font-size: 11.5px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wbg-gskill-acts { flex: none; display: inline-flex; align-items: center; gap: 6px; }
.wbg-gskill-done { font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); padding: 0 4px; }
.wbg-gskill-prev { max-height: 200px; overflow-y: auto; }
/* ── 2026-12-01 技能管理主路由连线图（纯主题变量，合法圆角档位） ────────── */
.wbg-smap-legend { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
.wbg-smap-legend-k { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary); margin-right: 2px; }
.wbg-smap-pill { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px; cursor: pointer; transition: border-color .14s ease, background .14s ease, color .14s ease; }
.wbg-smap-pill:hover { color: var(--dsw-alias-label-primary); border-color: var(--smap-c, var(--dsw-alias-brand-primary)); }
.wbg-smap-pill.is-active { border-color: var(--smap-c, var(--dsw-alias-brand-primary)); background: color-mix(in srgb, var(--smap-c, var(--dsw-alias-brand-primary)) 14%, var(--dsw-alias-bg-layer-1)); color: var(--smap-c, var(--dsw-alias-brand-primary)); font-weight: 600; }
.wbg-smap-swatch { width: 14px; height: 3px; border-radius: 4px; background: var(--smap-c, var(--dsw-alias-brand-primary)); flex: none; }
.wbg-smap-cnt { font-size: 10px; opacity: .78; font-variant-numeric: tabular-nums; }
.wbg-smap-canvas { position: relative; display: flex; flex-direction: column; gap: 40px; padding: 14px 16px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 75%, transparent); background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 55%, transparent); }
.wbg-smap-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; overflow: visible; }
.wbg-smap-tier { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 10px; }
.wbg-smap-tier-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wbg-smap-edge { transition: opacity .16s ease; }
.wbg-smap-edge.is-dim { opacity: .16; }
.wbg-smap-path { fill: none; stroke: var(--smap-c, var(--dsw-alias-brand-primary)); stroke-width: 2; stroke-linecap: round; opacity: .82; transition: stroke-width .14s ease, opacity .14s ease; }
.wbg-smap-edge.is-focus .wbg-smap-path { stroke-width: 2.6; opacity: 1; stroke-dasharray: 6 4; animation: wbg-link-flow 1s linear infinite; }
.wbg-smap-dot, .wbg-smap-arrow { fill: var(--smap-c, var(--dsw-alias-brand-primary)); opacity: .9; }
.wbg-smap-edge.is-focus .wbg-smap-dot, .wbg-smap-edge.is-focus .wbg-smap-arrow { opacity: 1; }
.wbg-smap-rcdot { width: 8px; height: 8px; border-radius: 50%; background: var(--smap-c, var(--dsw-alias-brand-primary)); flex: none; }
.wbg-dskill-card { position: relative; z-index: 2; transition: border-color .14s ease, opacity .16s ease, box-shadow .14s ease; }
.wbg-dskill-card[data-route-color] { border-left: 3px solid var(--smap-c, var(--dsw-alias-brand-primary)); }
.wbg-dskill-card[data-dim="true"] { opacity: .44; }
.wbg-dskill-card[data-focus="true"] { border-color: var(--smap-c, var(--dsw-alias-brand-primary)); box-shadow: 0 0 0 1px color-mix(in srgb, var(--smap-c, var(--dsw-alias-brand-primary)) 32%, transparent); }
.wbg-dskill-routed-chip[data-color] { background: color-mix(in srgb, var(--smap-c, var(--dsw-alias-brand-primary)) 13%, transparent); color: var(--smap-c, var(--dsw-alias-brand-primary)); border: 0; cursor: pointer; }
[data-color="0"], [data-route-color="0"] { --smap-c: var(--dsw-alias-brand-primary); }
[data-color="1"], [data-route-color="1"] { --smap-c: var(--dsw-alias-state-warn-primary, var(--dsw-alias-brand-primary)); }
[data-color="2"], [data-route-color="2"] { --smap-c: var(--dsw-alias-state-success-primary, var(--dsw-alias-brand-primary)); }
[data-color="3"], [data-route-color="3"] { --smap-c: var(--dsw-alias-state-done-primary, var(--dsw-alias-brand-primary)); }
[data-color="4"], [data-route-color="4"] { --smap-c: var(--dsw-alias-state-error-primary, var(--dsw-alias-brand-primary)); }
[data-color="5"], [data-route-color="5"] { --smap-c: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
@media (prefers-reduced-motion: reduce) { .wbg-smap-edge.is-focus .wbg-smap-path { animation: none; } }



/* ═══════════════════════════════════════════════════════════════════════════
   墨枢 Studio (v4) — Tonal Elevation Dual-Mode Skin (.wb-root[data-skin="moshu"])
   自动跟随 DSH 亮/暗主题；切换为 data-skin="native" 可一键还原 DSH 原生视觉。
   ═══════════════════════════════════════════════════════════════════════════ */

.wb-root[data-skin="moshu"] {
  --ms-bg: #FFF8F6;
  --ms-surface: #FFF8F6;
  --ms-surf-lowest: #FFFFFF;
  --ms-surf-low: #FFF1EC;
  --ms-surf: #FCEAE4;
  --ms-surf-high: #F6E4DF;
  --ms-surf-highest: #F1DFD9;
  --ms-primary: #9A4522;
  --ms-on-primary: #FFFFFF;
  --ms-primary-container: #E07B53;
  --ms-on-primary-container: #581A00;
  --ms-secondary: #815342;
  --ms-secondary-container: #FEC1AB;
  --ms-on-secondary-container: #7A4D3C;
  --ms-tertiary: #006A66;
  --ms-on-tertiary: #FFFFFF;
  --ms-error: #BA1A1A;
  --ms-error-container: #FFDAD6;
  --ms-on-error-container: #93000A;
  --ms-on-surface: #231A16;
  --ms-on-surface-variant: #55433C;
  --ms-outline: #88726B;
  --ms-outline-variant: #DBC1B8;

  /* 映射插件内部变量，让阅读器、编辑器、右键菜单、弹层与回收站自动融入墨枢暖色体系 */
  --dsw-alias-bg-base: var(--ms-bg);
  --dsw-alias-bg-layer-1: var(--ms-surf-lowest);
  --dsw-alias-bg-layer-2: var(--ms-surf-low);
  --dsw-alias-bg-module-platform: var(--ms-surf-low);
  --dsw-alias-bg-hover: var(--ms-surf-high);
  --dsw-alias-bg-active: var(--ms-surf-highest);
  --dsw-alias-label-primary: var(--ms-on-surface);
  --dsw-alias-label-secondary: var(--ms-on-surface-variant);
  --dsw-alias-label-tertiary: var(--ms-outline);
  --dsw-alias-border-l1: color-mix(in srgb, var(--ms-outline-variant) 42%, transparent);
  --dsw-alias-border-l2: color-mix(in srgb, var(--ms-outline-variant) 30%, transparent);
  --dsw-alias-brand-primary: var(--ms-primary);

  background: var(--ms-bg);
  color: var(--ms-on-surface);
  font-feature-settings: "tnum" 1;
}

body[data-ds-dark-theme] .wb-root[data-skin="moshu"],
html.dark .wb-root[data-skin="moshu"],
[data-theme="dark"] .wb-root[data-skin="moshu"] {
  --ms-bg: #1A110E;
  --ms-surface: #1A110E;
  --ms-surf-lowest: #140C09;
  --ms-surf-low: #231A16;
  --ms-surf: #271E1A;
  --ms-surf-high: #322824;
  --ms-surf-highest: #3D322F;
  --ms-primary: #FFB59A;
  --ms-on-primary: #5A1B00;
  --ms-primary-container: #E07B53;
  --ms-on-primary-container: #581A00;
  --ms-secondary: #F5B9A3;
  --ms-secondary-container: #663C2C;
  --ms-on-secondary-container: #E2A893;
  --ms-tertiary: #59D9D3;
  --ms-on-tertiary: #003735;
  --ms-error: #FFB4AB;
  --ms-error-container: #93000A;
  --ms-on-error-container: #FFDAD6;
  --ms-on-surface: #F1DFD9;
  --ms-on-surface-variant: #DBC1B8;
  --ms-outline: #A38C83;
  --ms-outline-variant: #55433C;
}

/* ── 顶栏统一按钮（原生 & 墨枢双皮肤可用） ── */
.wb-console-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.22));
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
}
.wb-console-btn:hover {
  background: var(--dsw-alias-bg-hover, rgba(128, 128, 128, 0.12));
}
.wb-console-btn[data-active="true"] {
  background: var(--dsw-alias-brand-primary, #4f7cff);
  color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base));
  border-color: transparent;
}

/* ── 墨枢顶栏 ── */
.wb-root[data-skin="moshu"] .wb-header {
  background: var(--ms-surf-low);
  border-bottom: 1px solid color-mix(in srgb, var(--ms-outline-variant) 28%, transparent);
  height: 48px;
  min-height: 48px;
  padding: 0 14px;
  gap: 8px;
}
.wb-root[data-skin="moshu"] .wb-switch {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  border-radius: 10px;
  background: var(--ms-surf-lowest);
  border: none;
}
.wb-root[data-skin="moshu"] .wb-sw {
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  height: 30px;
  min-width: auto;
  padding: 0 12px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--ms-on-surface-variant);
  font-size: 12.5px;
  font-weight: 500;
  transition: background 140ms ease, color 140ms ease;
}
.wb-root[data-skin="moshu"] .wb-sw svg {
  width: 15px;
  height: 15px;
}
.wb-root[data-skin="moshu"] .wb-sw .wb-sw-label {
  font-size: 12.5px;
  line-height: 1;
}
.wb-root[data-skin="moshu"] .wb-sw:hover {
  background: var(--ms-surf);
  color: var(--ms-on-surface);
}
.wb-root[data-skin="moshu"] .wb-sw[data-active="true"] {
  background: var(--ms-surf-high);
  color: var(--ms-primary);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
.wb-root[data-skin="moshu"] .wb-console-btn {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface);
  border: none;
  border-radius: 8px;
  height: 30px;
  padding: 0 12px;
  font-weight: 500;
}
.wb-root[data-skin="moshu"] .wb-console-btn:hover {
  background: var(--ms-surf-highest);
}
.wb-root[data-skin="moshu"] .wb-console-btn[data-active="true"] {
  background: var(--ms-primary-container);
  color: var(--ms-on-primary-container);
  font-weight: 600;
}
.wb-root[data-skin="moshu"] .wb-ws-btn,
.wb-root[data-skin="moshu"] .wb-iconbtn {
  background: transparent;
  border: none;
  color: var(--ms-on-surface-variant);
  border-radius: 8px;
}
.wb-root[data-skin="moshu"] .wb-ws-btn {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface);
  padding: 0 10px;
  height: 30px;
}
.wb-root[data-skin="moshu"] .wb-ws-btn:hover,
.wb-root[data-skin="moshu"] .wb-iconbtn:hover {
  background: var(--ms-surf-highest);
  color: var(--ms-on-surface);
}
.wb-root[data-skin="moshu"] .wb-iconbtn[data-active="true"] {
  background: var(--ms-secondary-container);
  color: var(--ms-on-secondary-container);
}
.wb-root[data-skin="moshu"] .wb-skin-btn[data-active="true"] {
  background: transparent;
  color: var(--ms-primary);
}
.wb-root[data-skin="moshu"] .wb-hsep {
  background: color-mix(in srgb, var(--ms-outline-variant) 45%, transparent);
}

/* ── 左侧导航栏（素材区 / 文案区 / 写作区） ── */
.wb-root[data-skin="moshu"] .dn-side,
.wb-root[data-skin="moshu"] .cb-list,
.wb-root[data-skin="moshu"] .wbg-list {
  background: var(--ms-surf-low);
  border-right: 1px solid color-mix(in srgb, var(--ms-outline-variant) 22%, transparent);
}
.wb-root[data-skin="moshu"] .dn-search-in,
.wb-root[data-skin="moshu"] .cb-search-in,
.wb-root[data-skin="moshu"] .wbg-search-in,
.wb-root[data-skin="moshu"] .dn-side input[type="search"],
.wb-root[data-skin="moshu"] .cb-list input[type="search"],
.wb-root[data-skin="moshu"] .wbg-list input[type="search"] {
  background: var(--ms-surf-high);
  border: 1px solid transparent;
  border-radius: 8px;
  color: var(--ms-on-surface);
}
.wb-root[data-skin="moshu"] .dn-side input[type="search"]:focus,
.wb-root[data-skin="moshu"] .cb-list input[type="search"]:focus,
.wb-root[data-skin="moshu"] .wbg-list input[type="search"]:focus {
  border-color: color-mix(in srgb, var(--ms-primary) 55%, transparent);
  background: var(--ms-surf-lowest);
}
.wb-root[data-skin="moshu"] .dn-row.is-dir,
.wb-root[data-skin="moshu"] .ct-row.is-dir,
.wb-root[data-skin="moshu"] .wbg-proj-h,
.wb-root[data-skin="moshu"] .wbg-sec-h {
  background: var(--ms-surf);
  border-radius: 8px;
  color: var(--ms-on-surface);
}
.wb-root[data-skin="moshu"] .dn-row:hover,
.wb-root[data-skin="moshu"] .ct-row:hover,
.wb-root[data-skin="moshu"] .wbg-item:hover {
  background: var(--ms-surf-high);
  border-radius: 8px;
}
.wb-root[data-skin="moshu"] .dn-row[data-active="true"],
.wb-root[data-skin="moshu"] .ct-row[data-active="true"],
.wb-root[data-skin="moshu"] .wbg-item[data-active="true"] {
  background: var(--ms-surf-highest);
  color: var(--ms-primary);
  border-radius: 8px;
}

/* ── 启动台空态（素材区 & 文案区 3 张概览卡 + 最近打开） ── */
.vp-launchpad {
  align-items: stretch !important;
  justify-content: flex-start !important;
  text-align: left !important;
  max-width: 820px;
  width: 100%;
  margin: 0 auto;
  padding: 36px 32px !important;
  gap: 28px !important;
}
.vp-empty-hd {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.vp-empty-hd-l {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.vp-launchpad .vp-empty-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.vp-launchpad .vp-empty-sub {
  margin: 0;
  font-size: 13px;
  opacity: 0.78;
}
.vp-empty-acts {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.vp-lp-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background 140ms ease, transform 120ms ease;
}
.vp-lp-btn:hover {
  background: var(--dsw-alias-bg-hover, rgba(128, 128, 128, 0.16));
}
.vp-lp-btn.is-primary {
  background: var(--dsw-alias-brand-primary, #4f7cff);
  color: var(--dsw-alias-label-primary-inverted, var(--dsw-alias-bg-base));
  border-color: transparent;
}
.vp-stats-sec {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.vp-sec-label {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  opacity: 0.72;
}
.vp-stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 640px) {
  .vp-stats-grid { grid-template-columns: 1fr; }
}
.vp-stat-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 18px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
}
.vp-stat-k {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, inherit);
  opacity: 0.85;
}
.vp-stat-v {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}
.vp-stat-v.is-sm {
  font-size: 20px;
  padding-top: 4px;
}
.vp-stat-d {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary, inherit);
  opacity: 0.75;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.vp-launchpad .vp-recent {
  width: 100%;
  max-width: none;
  margin-top: 0;
}

.wb-root[data-skin="moshu"] .vp-lp-btn {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface);
  border: none;
}
.wb-root[data-skin="moshu"] .vp-lp-btn:hover {
  background: var(--ms-surf-highest);
}
.wb-root[data-skin="moshu"] .vp-lp-btn.is-primary {
  background: var(--ms-primary-container);
  color: var(--ms-on-primary-container);
  font-weight: 600;
}
.wb-root[data-skin="moshu"] .vp-lp-btn.is-primary:hover {
  filter: brightness(1.06);
}
.wb-root[data-skin="moshu"] .vp-stat-card {
  background: var(--ms-surf);
  border: none;
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ms-on-surface) 4%, transparent);
}
.wb-root[data-skin="moshu"] .vp-stat-v {
  color: var(--ms-primary);
}
.wb-root[data-skin="moshu"] .vp-recent-item {
  background: var(--ms-surf);
  border: none;
  border-radius: 10px;
  padding: 10px 14px;
  margin-bottom: 6px;
}
.wb-root[data-skin="moshu"] .vp-recent-item:hover {
  background: var(--ms-surf-high);
}
.wb-root[data-skin="moshu"] .vp-recent-ic {
  color: var(--ms-primary);
}

/* ── 中央编辑区 & 回收站 ── */
.wb-root[data-skin="moshu"] .dn-main,
.wb-root[data-skin="moshu"] .cb-doc,
.wb-root[data-skin="moshu"] .wbg-doc,
.wb-root[data-skin="moshu"] .wb-trash {
  background: var(--ms-surface);
}
.wb-root[data-skin="moshu"] .dn-reader::before {
  background: var(--ms-surface);
}
.wb-root[data-skin="moshu"] .dn-btn-primary {
  background: var(--ms-primary-container);
  color: var(--ms-on-primary-container);
  border-color: transparent;
  font-weight: 600;
}
.wb-root[data-skin="moshu"] .dn-btn-primary:hover {
  filter: brightness(1.06);
}

/* ── 右侧助手栏 & 目录开关 ── */
.cb-toc-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.22));
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  font-size: 11.5px;
  cursor: pointer;
  margin-left: auto;
  flex-shrink: 0;
  transition: background 140ms ease, color 140ms ease;
}
.cb-toc-btn:hover {
  background: var(--dsw-alias-bg-hover, rgba(128, 128, 128, 0.12));
  color: var(--dsw-alias-label-primary, inherit);
}
.cb-toc-btn[data-active="true"] {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4f7cff) 16%, transparent);
  color: var(--dsw-alias-brand-primary, #4f7cff);
  border-color: transparent;
}
.cb-toc-cnt {
  font-size: 10.5px;
  opacity: 0.8;
  font-variant-numeric: tabular-nums;
}

.wb-root[data-skin="moshu"] .cb-aside {
  background: var(--ms-surf-low);
  border-left: 1px solid color-mix(in srgb, var(--ms-outline-variant) 22%, transparent);
}
.wb-root[data-skin="moshu"] .cb-aside-h {
  background: var(--ms-surf);
  border-bottom: 1px solid color-mix(in srgb, var(--ms-outline-variant) 20%, transparent);
  min-height: 42px;
  padding: 0 12px;
}
.wb-root[data-skin="moshu"] .cb-aside-ic {
  color: var(--ms-primary);
}
.wb-root[data-skin="moshu"] .cb-status {
  background: color-mix(in srgb, var(--ms-tertiary) 16%, transparent);
  color: var(--ms-tertiary);
  border: none;
  border-radius: 9999px;
  padding: 2px 8px;
  font-weight: 500;
}
.wb-root[data-skin="moshu"] .cb-status-dot {
  background: var(--ms-tertiary);
}
.wb-root[data-skin="moshu"] .cb-status-dot[data-running="true"] {
  background: var(--ms-primary);
}
.wb-root[data-skin="moshu"] .cb-toc-btn {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface-variant);
  border: none;
}
.wb-root[data-skin="moshu"] .cb-toc-btn[data-active="true"] {
  background: var(--ms-secondary-container);
  color: var(--ms-on-secondary-container);
}
.wb-root[data-skin="moshu"] .cb-sess-trigger {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface);
  border: none;
  border-radius: 6px;
}
.wb-root[data-skin="moshu"] .cb-outline {
  background: var(--ms-surf-low);
}
.wb-root[data-skin="moshu"] .cb-outline-h {
  background: var(--ms-surf);
  border-bottom: 1px solid color-mix(in srgb, var(--ms-outline-variant) 18%, transparent);
}
.wb-root[data-skin="moshu"] .cb-outline-item[data-active="true"] {
  background: var(--ms-surf-highest);
  color: var(--ms-primary);
  border-radius: 6px;
}
.wb-root[data-skin="moshu"] .cb-msg-user .cb-msg-text {
  background: var(--ms-primary-container);
  color: var(--ms-on-primary-container);
  border: none;
  border-radius: 12px 12px 4px 12px;
}
.wb-root[data-skin="moshu"] .cb-msg-ai .cb-msg-text {
  background: var(--ms-surf);
  color: var(--ms-on-surface);
  border: none;
  border-radius: 12px 12px 12px 4px;
}
.wb-root[data-skin="moshu"] .cb-msg-act {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface-variant);
  border: none;
  border-radius: 6px;
}
.wb-root[data-skin="moshu"] .cb-msg-act:hover:not(:disabled) {
  background: var(--ms-surf-highest);
  color: var(--ms-on-surface);
}
.wb-root[data-skin="moshu"] .cb-ctx-bar {
  background: var(--ms-surf);
  border: none;
  border-radius: 8px;
  margin: 0 10px 6px;
  padding: 6px 10px;
  color: var(--ms-on-surface-variant);
}
.wb-root[data-skin="moshu"] .cb-input {
  background: var(--ms-surf-high);
  border: 1px solid color-mix(in srgb, var(--ms-outline-variant) 28%, transparent);
  border-radius: 12px;
  margin: 0 10px 10px;
  padding: 8px 10px;
}
.wb-root[data-skin="moshu"] .cb-input:focus-within {
  border-color: color-mix(in srgb, var(--ms-primary) 60%, transparent);
}
.wb-root[data-skin="moshu"] .cb-input-area {
  background: transparent;
  color: var(--ms-on-surface);
}
.wb-root[data-skin="moshu"] .cb-model-btn,
.wb-root[data-skin="moshu"] .cb-ptool-btn,
.wb-root[data-skin="moshu"] .cb-skill-btn {
  background: var(--ms-surf-highest);
  color: var(--ms-on-surface-variant);
  border: none;
  border-radius: 7px;
}
.wb-root[data-skin="moshu"] .cb-model-btn:hover,
.wb-root[data-skin="moshu"] .cb-ptool-btn:hover:not(:disabled),
.wb-root[data-skin="moshu"] .cb-skill-btn:hover:not(:disabled) {
  color: var(--ms-primary);
}
.wb-root[data-skin="moshu"] .cb-send {
  background: var(--ms-primary-container);
  color: var(--ms-on-primary-container);
  border: none;
  border-radius: 8px;
}
.wb-root[data-skin="moshu"] .cb-send.cb-stop {
  background: var(--ms-error-container);
  color: var(--ms-on-error-container);
}

/* ── 控制台 2-Pane 技能检查器（原生 & 墨枢双皮肤可用） ── */
.wbg-skills-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 310px;
  gap: 16px;
  align-items: start;
}
@media (max-width: 980px) {
  .wbg-skills-layout { grid-template-columns: 1fr; }
}
.wbg-skill-inspector {
  position: sticky;
  top: 12px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
}
.wbg-insp-k {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  opacity: 0.65;
}
.wbg-insp-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.wbg-insp-name {
  font-size: 16px;
  font-weight: 700;
  word-break: break-all;
}
.wbg-insp-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 9999px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4f7cff) 16%, transparent);
  color: var(--dsw-alias-brand-primary, #4f7cff);
  flex-shrink: 0;
}
.wbg-insp-desc {
  font-size: 12.5px;
  line-height: 1.6;
  opacity: 0.86;
}
.wbg-insp-sec {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wbg-insp-sec-k {
  font-size: 11.5px;
  font-weight: 600;
  opacity: 0.7;
}
.wbg-insp-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.wbg-insp-path {
  display: block;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(0, 0, 0, 0.1));
  font-size: 11.5px;
  word-break: break-all;
}
.wbg-insp-foot {
  display: flex;
  gap: 8px;
  padding-top: 6px;
}
.wbg-insp-btn {
  flex: 1;
  height: 34px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.wbg-insp-btn:hover {
  background: var(--dsw-alias-bg-hover, rgba(128, 128, 128, 0.14));
}
.wbg-insp-btn.is-danger {
  color: var(--dsw-alias-state-error-primary, #e5484d);
  border-color: rgba(229, 72, 77, 0.3);
}
.wbg-dskill-card[data-selected="true"] {
  outline: 2px solid var(--dsw-alias-brand-primary, #4f7cff);
  outline-offset: -1px;
}

/* ── 墨枢创作控制台（运行概览 / Agent 配置 / 技能管理） ── */
.wb-root[data-skin="moshu"] .wbg-console {
  background: var(--ms-bg);
}
.wb-root[data-skin="moshu"] .wbg-console-topbar {
  background: var(--ms-surf-low);
  border-bottom: 1px solid color-mix(in srgb, var(--ms-outline-variant) 22%, transparent);
  padding: 10px 18px;
}
.wb-root[data-skin="moshu"] .wbg-console-top-title {
  color: var(--ms-on-surface);
  font-weight: 700;
}
.wb-root[data-skin="moshu"] .wbg-console-seg {
  background: var(--ms-surf-lowest);
  border: none;
  border-radius: 10px;
  padding: 3px;
}
.wb-root[data-skin="moshu"] .wbg-console-seg-btn {
  border-radius: 7px;
  color: var(--ms-on-surface-variant);
}
.wb-root[data-skin="moshu"] .wbg-console-seg-btn.is-active {
  background: var(--ms-surf-high);
  color: var(--ms-primary);
  font-weight: 600;
}
.wb-root[data-skin="moshu"] .wbg-cpill {
  background: color-mix(in srgb, var(--ms-tertiary) 16%, transparent);
  color: var(--ms-tertiary);
  border: none;
  border-radius: 9999px;
}
.wb-root[data-skin="moshu"] .wbg-cpill.is-run {
  background: color-mix(in srgb, var(--ms-primary) 18%, transparent);
  color: var(--ms-primary);
}
.wb-root[data-skin="moshu"] .wbg-console-back,
.wb-root[data-skin="moshu"] .wbg-crefresh,
.wb-root[data-skin="moshu"] .wbg-import-btn {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface);
  border: none;
  border-radius: 8px;
}
.wb-root[data-skin="moshu"] .wbg-console-back:hover,
.wb-root[data-skin="moshu"] .wbg-crefresh:hover,
.wb-root[data-skin="moshu"] .wbg-import-btn:hover {
  background: var(--ms-surf-highest);
}
.wb-root[data-skin="moshu"] .wbg-exp-list {
  background: var(--ms-surf-low);
  border: none;
  border-radius: 12px;
}
.wb-root[data-skin="moshu"] .wbg-exp-item {
  background: transparent;
  border: none;
  border-radius: 10px;
}
.wb-root[data-skin="moshu"] .wbg-exp-item:hover {
  background: var(--ms-surf-high);
}
.wb-root[data-skin="moshu"] .wbg-exp-item[data-active="true"] {
  background: var(--ms-surf-highest);
  color: var(--ms-primary);
}
.wb-root[data-skin="moshu"] .wbg-exp-kind.is-lead {
  background: var(--ms-secondary-container);
  color: var(--ms-on-secondary-container);
}
.wb-root[data-skin="moshu"] .wbg-exp-detail {
  background: var(--ms-surf);
  border: none;
  border-radius: 12px;
}
.wb-root[data-skin="moshu"] .wbg-exp-sec {
  background: transparent;
  border: none;
}
.wb-root[data-skin="moshu"] .wbg-exp-input,
.wb-root[data-skin="moshu"] .wbg-exp-textarea,
.wb-root[data-skin="moshu"] .wbg-exp-path {
  background: var(--ms-surf-lowest);
  border: 1px solid transparent;
  border-radius: 8px;
  color: var(--ms-on-surface);
}
.wb-root[data-skin="moshu"] .wbg-exp-input:focus,
.wb-root[data-skin="moshu"] .wbg-exp-textarea:focus {
  border-color: color-mix(in srgb, var(--ms-primary) 55%, transparent);
}
.wb-root[data-skin="moshu"] .wbg-exp-tool-mini {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface-variant);
  border: none;
  border-radius: 8px;
}
.wb-root[data-skin="moshu"] .wbg-exp-tool-mini.is-on {
  background: var(--ms-secondary-container);
  color: var(--ms-on-secondary-container);
  font-weight: 600;
}
.wb-root[data-skin="moshu"] .wbg-skill-card {
  background: var(--ms-surf-lowest);
  border: none;
  border-radius: 10px;
}
.wb-root[data-skin="moshu"] .wbg-skill-card.is-on {
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ms-primary) 50%, transparent);
}
.wb-root[data-skin="moshu"] .wbg-cpanel,
.wb-root[data-skin="moshu"] .wbg-step-card,
.wb-root[data-skin="moshu"] .wbg-dskill-card,
.wb-root[data-skin="moshu"] .wbg-skill-inspector {
  background: var(--ms-surf);
  border: none;
  border-radius: 12px;
}
.wb-root[data-skin="moshu"] .wbg-dskill-card:hover {
  background: var(--ms-surf-high);
}
.wb-root[data-skin="moshu"] .wbg-dskill-card[data-selected="true"] {
  background: var(--ms-surf-highest);
  outline: 2px solid var(--ms-primary);
}
.wb-root[data-skin="moshu"] .wbg-insp-badge {
  background: var(--ms-secondary-container);
  color: var(--ms-on-secondary-container);
}
.wb-root[data-skin="moshu"] .wbg-insp-path {
  background: var(--ms-surf-lowest);
  color: var(--ms-on-surface-variant);
}
.wb-root[data-skin="moshu"] .wbg-insp-btn {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface);
  border: none;
}
.wb-root[data-skin="moshu"] .wbg-insp-btn:hover {
  background: var(--ms-surf-highest);
}
.wb-root[data-skin="moshu"] .wbg-insp-btn.is-danger {
  background: var(--ms-error-container);
  color: var(--ms-on-error-container);
}
.wb-root[data-skin="moshu"] .wbg-smap-pill {
  background: var(--ms-surf-high);
  color: var(--ms-on-surface-variant);
  border: none;
  border-radius: 9999px;
}
.wb-root[data-skin="moshu"] .wbg-smap-pill.is-active {
  background: var(--ms-secondary-container);
  color: var(--ms-on-secondary-container);
}
`

    const appliedContexts = typeof WeakSet === 'function' ? new WeakSet() : null

    function apply(ctx) {
      // 包里有两条组件行，同一个客户端上下文可能被 apply 两次；按 ctx 去重。
      if (appliedContexts !== null) {
        if (appliedContexts.has(ctx)) return
        appliedContexts.add(ctx)
      }
      const locale = typeof ctx.get === 'function' ? ctx.get('locale') : undefined
      const translate =
        locale && typeof locale.bind === 'function'
          ? locale.bind(NS)
          : (key) => (Object.prototype.hasOwnProperty.call(DICT.zh, key) ? DICT.zh[key] : key)
      const t = typeof translate === 'function' ? translate : (key) => key

      if (locale && typeof locale.register === 'function') {
        ctx.effect(() => locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'dsh-notes: dictionaries')
      }

      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-plugin', 'dsh-notes')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => {
          style.remove()
        }
      }, 'dsh-notes: styles')

      // 一个侧栏入口「工作台」+ 一个主面板；面板内分素材库 / 文案 / 写作 / 回收站四个板块。
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, () => h(WorkbenchPage, { t, ctx })))

      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 35, label: () => t('panel') },
          VaultIcon,
        ),
      )
    }

    return { name: 'dsh-doclib', inject: ['slots', 'locale'], apply }
  },
})
