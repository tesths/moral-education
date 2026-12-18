import { expect, open, test } from "nsh/test";

// Stubbed backend responses matching the real REST contract.
const loginBody = {
  token: "test-token",
  user: {
    id: 7,
    account: "s1001",
    name: "张三",
    role: "student",
    grade_id: null,
    class_id: null,
    roleId: 1,
    allRoles: [{ id: 1, role: "student", grade_id: null, class_id: null }],
  },
  roles: [{ id: 1, role: "student", grade_id: null, class_id: null }],
  currentRoleId: 1,
};

const grades = [
  { id: 1, name: "一年级" },
  { id: 2, name: "二年级" },
];
const classes = [
  { id: 11, name: "1班", grade_id: 1, grade_name: "一年级" },
  { id: 21, name: "1班", grade_id: 2, grade_name: "二年级" },
];
const rules = [
  { id: 101, name: "走廊追逐", type: "subtract", category: "纪律", default_score: 1, enabled: 1 },
  { id: 102, name: "主动问好", type: "add", category: "礼仪", default_score: 2, enabled: 1 },
  { id: 103, name: "课间", type: "subtract", category: "课间", default_score: 3, enabled: 1 },
];

const recordsList = [
  {
    id: 9001,
    class_id: 11,
    class_name: "1班",
    rule_item_id: 101,
    rule_name: "走廊追逐",
    category: "纪律",
    type: "subtract",
    score: -1,
    reason: "走廊跑动",
    recorder_user_id: 7,
    recorder_name: "张三",
    recorder_role: "student",
    status: "active",
    created_at: "2026-11-30 10:00:00",
  },
];

const network = () => ({
  "POST https://deyu-stage.dididigu.com/api/auth/login": { body: loginBody },
  "GET https://deyu-stage.dididigu.com/api/admin/grades": { body: grades },
  "GET https://deyu-stage.dididigu.com/api/admin/classes": { body: classes },
  "GET https://deyu-stage.dididigu.com/api/admin/rules?enabled=1": { body: rules },
  "POST https://deyu-stage.dididigu.com/api/records": { body: { id: 12345 } },
  "GET https://deyu-stage.dididigu.com/api/records?limit=100&offset=0": { body: recordsList },
});

// 日期默认是空、必须选择：在日期文本框里填入今天的日期（YYYY-MM-DD）。
// （测试引擎为桌面形态，DateField 走文本输入分支，直接填写 testID=date-input。）
async function pickToday(app: any) {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const iso = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  await app.type("id:date-input", iso);
}

test("登录后顶栏右上角显示监督员姓名", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");
  // 顶栏姓名徽标存在且显示登录人姓名「张三」
  expect(app.shows("id:supervisor-name")).toBe(true);
  expect(app.texts()).toContain("张三");
});

test("日期默认是空，未选日期不能提交", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");
  await app.press("选择项目");
  await app.press("role:option[走廊追逐（1分）]");
  await app.press("id:score-0-1");
  // 不选日期直接提交 -> 被拦截
  await app.press("id:submit-btn");
  await app.waitFor("请选择日期");
  expect(app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records")).length).toBe(0);
});

test("监督员登录并提交一条扣分", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });

  // Login screen shows
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");

  // Record page appears
  await app.waitFor("录入评分");

  // Choose grade -> class (Select opens as list; press trigger then item title)
  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");

  // Choose a subtract rule and a score
  // type defaults to subtract; open the project select
  await app.press("选择项目");
  await app.press("role:option[走廊追逐（1分）]");
  await app.press("id:score-0-1");

  // Submit
  await pickToday(app);
  await app.press("id:submit-btn");

  // A submit request was made
  const posts = app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records"));
  expect(posts.length).toBe(1);
  const body = JSON.parse(posts[0].body || "{}");
  expect(body.class_id).toBe(11);
  expect(body.type).toBe("subtract");
  expect(body.score).toBe(1);
  expect(body.rule_item_id).toBe(101);
  // 提交的日期为所选日期（YYYY-MM-DD）
  expect(body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test("登录失败显示错误提示", async () => {
  const net = {
    ...network(),
    "POST https://deyu-stage.dididigu.com/api/auth/login": {
      status: 401,
      body: { statusMessage: "账号或密码错误" },
    },
  };
  const app = await open("./App.tsx", { platform: "macos", network: net });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "wrong");
  await app.keyboard.press("Enter");
  await app.waitFor("账号或密码错误");
  // still on the login screen
  expect(app.shows("id:account")).toBe(true);
});

test("入口不可用时显示连接错误且不请求 Worker 域名", async () => {
  const net = {
    ...network(),
    "POST https://deyu-stage.dididigu.com/api/auth/login": {
      status: 522,
      body: { statusMessage: "入口连接超时" },
    },
  };
  const app = await open("./App.tsx", { platform: "macos", network: net });

  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("入口连接超时");
  expect(app.shows("id:account")).toBe(true);

  const requests = app.requests();
  expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
    "POST https://deyu-stage.dididigu.com/api/auth/login",
  ]);
  expect(JSON.parse(requests[0].body || "{}").portal).toBe("student");
});

test("登录超时后仍可从香港入口重新登录", async () => {
  const loginRoute = "POST https://deyu-stage.dididigu.com/api/auth/login";
  let loginRequests = 0;
  const app = await open("./App.tsx", {
    clock: {},
    network: {
      ...network(),
      [loginRoute]: () => ({ body: loginBody, delay: ++loginRequests === 1 ? 20_000 : 0 }),
    },
  });

  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.clock!.runFor(16_000);
  await app.waitFor("网络超时，请检查网络");
  expect(loginRequests).toBe(1);

  await app.press("id:login-btn");
  await app.waitFor("录入评分");
  await app.clock!.runFor(5_000);
  expect(loginRequests).toBe(2);
  expect(app.requests().every(({ url }) => url.startsWith("https://deyu-stage.dididigu.com/"))).toBe(true);
});

test("香港入口恢复后手动重试即可读取评分基础数据", async () => {
  const gradesUrl = "https://deyu-stage.dididigu.com/api/admin/grades";
  let gradeRequests = 0;
  const app = await open("./App.tsx", {
    network: {
      ...network(),
      [`GET ${gradesUrl}`]: () => ++gradeRequests === 1
        ? { status: 503, body: { statusMessage: "入口暂不可用" } }
        : { body: grades },
    },
  });

  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("入口暂不可用");
  expect(gradeRequests).toBe(1);

  await app.press("重试");
  await app.waitUntil(() => !app.shows("入口暂不可用"));
  await app.press("id:grade-select");
  await app.waitFor("一年级");
  expect(gradeRequests).toBe(2);
  expect(app.requests().every(({ url }) => url.startsWith("https://deyu-stage.dididigu.com/"))).toBe(true);
});

test("升级后从香港入口恢复使用过旧备用地址的会话", async () => {
  const app = await open("./App.tsx", {
    storage: {
      "deyu.baseUrl": "https://deyu-worker.dididigu.com",
      "deyu.token": loginBody.token,
      "deyu.user": JSON.stringify(loginBody.user),
    },
    network: network(),
  });

  await app.waitFor("录入评分");
  await app.press("id:grade-select");
  await app.waitFor("一年级");
  expect(app.storage()["deyu.baseUrl"]).toBe("https://deyu-stage.dididigu.com");
  const requests = app.requests();
  expect(requests.some(({ method, url }) => method === "GET" && url.endsWith("/api/admin/grades"))).toBe(true);
  expect(requests.every(({ url }) => url.startsWith("https://deyu-stage.dididigu.com/"))).toBe(true);
});

test("恢复用户明确设置的其他服务器地址", async () => {
  const customBase = "https://deyu-test.dididigu.com";
  const net = Object.fromEntries(Object.entries(network()).map(([route, response]) => [
    route.replace("https://deyu-stage.dididigu.com", customBase), response,
  ]));
  const app = await open("./App.tsx", {
    storage: { "deyu.baseUrl": customBase },
    network: net,
  });

  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");
  await app.press("id:grade-select");
  await app.waitFor("一年级");
  expect(app.storage()["deyu.baseUrl"]).toBe(customBase);
  expect(app.requests().every(({ url }) => url.startsWith(`${customBase}/`))).toBe(true);
});

test("未选班级不能提交", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");
  // press submit with nothing chosen
  await app.press("id:submit-btn");
  await app.waitFor("请先选择班级");
  // no record was created
  const posts = app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records"));
  expect(posts.length).toBe(0);
});

test("加分类型提交", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");

  // switch to add
  await app.press("id:type-add");
  await app.press("选择项目");
  await app.press("role:option[主动问好（2分）]");
  await app.press("id:score-0-2");
  await pickToday(app);
  await app.press("id:submit-btn");

  const posts = app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records"));
  expect(posts.length).toBe(1);
  const body = JSON.parse(posts[0].body || "{}");
  expect(body.type).toBe("add");
  expect(body.score).toBe(2);
  expect(body.rule_item_id).toBe(102);
});

test("一次提交多条记录", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");

  // first entry: pick rule + a fixed score level
  await app.press("选择项目");
  await app.press("role:option[走廊追逐（1分）]");
  await app.press("id:score-0-1");

  // add a second entry row
  await app.press("添加一项");
  await app.waitFor("text:选择项目");
  await app.press("text:选择项目");
  await app.press("role:option[课间（3分）]");
  // second row's score chip — there are two score pickers now; press the 1.5 chip of the last row.
  // Both rows share the same score chip testIDs; press the visible 1.5 that belongs to row 2.
  const beforeCount = app.requests().length;
  // Use the second occurrence: press the last "1.5" chip by pressing by label may be ambiguous;
  // simplest: set row2 score to 1.5 via its chip (score-1.5 appears twice; press first then it re-renders)
  await app.press("id:score-1-1.5");
  await pickToday(app);
  await app.press("id:submit-btn");

  const posts = app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records"));
  expect(posts.length).toBe(2);
  const bodies = posts.map((p) => JSON.parse(p.body || "{}"));
  expect(bodies.some((b) => b.rule_item_id === 101 && b.score === 1)).toBe(true);
});

test("切换年级会清空已选班级", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");
  await app.waitFor("1班");

  // change grade -> class should reset to placeholder
  await app.press("id:grade-select");
  await app.press("role:option[二年级]");
  await app.waitFor("选择班级");
  expect(app.texts().join()).not.toContain("1班");
});

test("只能从模板选：未选模板不能提交", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");
  // 填了分值但没选项目模板 -> 不能提交
  await app.press("id:score-0-1");
  await pickToday(app);
  await app.press("id:submit-btn");
  await app.waitFor("请选择项目并选择分值");
  const posts = app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records"));
  expect(posts.length).toBe(0);
});

test("加分类无模板时不能提交（无自定义输入）", async () => {
  // 后端只返回扣分模板，没有加分模板
  const net = {
    ...network(),
    "GET https://deyu-stage.dididigu.com/api/admin/rules?enabled=1": {
      body: [{ id: 101, name: "走廊追逐", type: "subtract", category: "纪律", default_score: 1, enabled: 1 }],
    },
  };
  const app = await open("./App.tsx", { platform: "macos", network: net });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");
  await app.press("id:type-add");
  await app.wait(300);
  // 提示应出现，且项目下拉里没有任何“自定义”选项
  await app.waitUntil(() => app.texts().some((t) => t.includes("暂无加分项模板")), { timeout: 5000 });
  const texts = app.texts().join();
  expect(texts).not.toContain("自定义");
  // 选班级 + 填分值 + 提交 -> 被拦截
  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");
  await app.press("id:score-0-1");
  await pickToday(app);
  await app.press("id:submit-btn");
  await app.waitFor("请选择项目并选择分值");
  expect(app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records")).length).toBe(0);
});

test("分值只有 0.5/1/1.5/2 四档（无 0）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");
  // 四个档位按钮都存在
  expect(app.shows("id:score-0-0.5")).toBe(true);
  expect(app.shows("id:score-0-1")).toBe(true);
  expect(app.shows("id:score-0-1.5")).toBe(true);
  expect(app.shows("id:score-0-2")).toBe(true);
  // 没有 0 档
  expect(app.shows("id:score-0-0")).toBe(false);
});

test("我的记录展示并可撤销", async () => {
  const net: Record<string, any> = {
    ...network(),
    "POST https://deyu-stage.dididigu.com/api/records/9001/void": () => ({ body: { ok: true } }),
  };
  const app = await open("./App.tsx", { platform: "macos", network: net });

  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  // Go to 我的 tab
  await app.press("我的");
  await app.waitFor("我提交的");

  // Record is listed
  await app.waitFor("走廊追逐");
  expect(app.texts().join()).toContain("-1");

  // Void it
  await app.press("label:撤销这条记录");
  await app.waitFor("已作废");
});

test("选择模板后自动带出合法默认分值（少点一次）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  await app.press("id:grade-select");
  await app.press("role:option[一年级]");
  await app.press("id:class-select");
  await app.press("role:option[1班]");

  // 走廊追逐默认 1 分（合法档位）→ 选模板后应自动选中 1 分，直接提交即可
  await app.press("选择项目");
  await app.press("role:option[走廊追逐（1分）]");
  await pickToday(app);
  await app.press("id:submit-btn");

  const posts = app.requests().filter((r) => r.method === "POST" && r.url.endsWith("/api/records"));
  expect(posts.length).toBe(1);
  const body = JSON.parse(posts[0].body || "{}");
  expect(body.rule_item_id).toBe(101);
  expect(body.score).toBe(1);
});

test("『我的』只显示本人提交，不含他人记录", async () => {
  const otherStudentRecord = {
    id: 8888,
    class_id: 11,
    class_name: "1班",
    rule_item_id: 101,
    rule_name: "别人的扣分",
    category: "纪律",
    type: "subtract",
    score: -2,
    reason: "别人的",
    recorder_user_id: 999, // 另一个学生
    recorder_name: "李四",
    recorder_role: "student",
    status: "active",
    created_at: "2026-11-30 09:00:00",
  };
  const net = {
    ...network(),
    "GET https://deyu-stage.dididigu.com/api/records?limit=100&offset=0": {
      body: [...recordsList, otherStudentRecord],
    },
  };
  const app = await open("./App.tsx", { platform: "macos", network: net });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  await app.press("我的");
  await app.waitFor("我提交的");
  await app.waitFor("走廊追逐");
  const texts = app.texts().join();
  expect(texts).toContain("走廊追逐"); // 本人的
  expect(texts).not.toContain("别人的扣分"); // 他人的不应出现
});

test("空闲 20 分钟后自动退出登录（静默回登录页）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network(), clock: {} });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");
  expect(app.shows("id:account")).toBe(false);

  // 快进 21 分钟（无任何操作）→ 触发 20 分钟空闲退出
  await app.clock!.runFor(21 * 60 * 1000);
  await app.waitFor("id:account");

  // 会话已被清除
  expect(app.storage()["deyu.token"]).toBeUndefined();
});

test("登录后有操作会重置空闲计时，不会中途退出", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network(), clock: {} });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");

  // 快进 15 分钟
  await app.clock!.runFor(15 * 60 * 1000);
  // 做一次操作（切到「我的」再切回「录入」），重置空闲计时
  await app.press("我的");
  await app.waitFor("我提交的");
  await app.press("录入");
  await app.waitFor("录入评分");

  // 再快进 15 分钟（距上次操作 15 分钟，仍在 20 分钟阈值内）
  await app.clock!.runFor(15 * 60 * 1000);
  // 仍然登录中，未回到登录页
  expect(app.shows("id:account")).toBe(false);
  expect(app.shows("录入评分")).toBe(true);

  // 再空闲 21 分钟才退出
  await app.clock!.runFor(21 * 60 * 1000);
  await app.waitFor("id:account");
});

// ============================================================
// 文明礼仪监督员管理员（supervisor_manager）· 学生端只读账号
// ============================================================

const managerLoginBody = {
  token: "mgr-token",
  user: {
    id: 88,
    account: "mgr01",
    name: "管理员甲",
    role: "supervisor_manager",
    grade_id: null,
    class_id: null,
    roleId: 2,
    allRoles: [{ id: 2, role: "supervisor_manager", grade_id: null, class_id: null }],
  },
  roles: [{ id: 2, role: "supervisor_manager", grade_id: null, class_id: null }],
  currentRoleId: 2,
};

// 管理员视角的全部记录（含其他监督员与他人记录）
const allRecords = [
  {
    id: 9101,
    class_id: 11,
    class_name: "1班",
    rule_item_id: 101,
    rule_name: "走廊追逐",
    category: "纪律",
    type: "subtract",
    score: -1,
    reason: "走廊跑动",
    recorder_user_id: 7,
    recorder_name: "张三",
    recorder_role: "student",
    status: "active",
    created_at: "2026-12-01 10:00:00",
  },
  {
    id: 9102,
    class_id: 21,
    class_name: "1班",
    rule_item_id: 102,
    rule_name: "主动问好",
    category: "礼仪",
    type: "add",
    score: 2,
    reason: "见到老师主动问好",
    recorder_user_id: 9,
    recorder_name: "李四",
    recorder_role: "student",
    status: "active",
    created_at: "2026-12-02 09:30:00",
  },
];

const statsSummary = {
  from: "2026-12-01",
  to: "2026-12-07",
  rows: [
    { class_id: 11, class_name: "1班", grade_id: 1, grade_name: "一年级", add_total: 2, sub_total: 1, net_score: 1, rank: 1, record_count: 2 },
    { class_id: 12, class_name: "2班", grade_id: 1, grade_name: "一年级", add_total: 0, sub_total: 3, net_score: -3, rank: 2, record_count: 1 },
  ],
  groups: [
    {
      grade_id: 1,
      grade_name: "一年级",
      rows: [
        { class_id: 11, class_name: "1班", grade_id: 1, grade_name: "一年级", add_total: 2, sub_total: 1, net_score: 1, rank: 1, record_count: 2 },
        { class_id: 12, class_name: "2班", grade_id: 1, grade_name: "一年级", add_total: 0, sub_total: 3, net_score: -3, rank: 2, record_count: 1 },
      ],
    },
  ],
  teacher_rows: [
    {
      teacher_id: 50, teacher_name: "王老师", teacher_role: "head_teacher", role_order: 0,
      class_id: 11, class_name: "1班", grade_id: 1, grade_name: "一年级",
      add_total: 1, sub_total: 0, net_score: 1, rank: 1,
    },
  ],
};

function managerNetwork(): Record<string, any> {
  return {
    ...network(),
    "POST https://deyu-stage.dididigu.com/api/auth/login": { body: managerLoginBody },
    "GET https://deyu-stage.dididigu.com/api/records?*": { body: allRecords },
    "GET https://deyu-stage.dididigu.com/api/stats/summary?*": { body: statsSummary },
  };
}

async function loginManager(app: any) {
  await app.waitFor("id:account");
  await app.type("id:account", "mgr01");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("记录查询");
}

test("管理员登录后进入只读「记录查询」页（不是录入页）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  // 底部 Tab = 记录查询 / 统计；没有「录入」「我的」
  expect(app.shows("记录查询")).toBe(true);
  expect(app.shows("统计")).toBe(true);
  expect(app.shows("录入")).toBe(false);
  expect(app.shows("录入评分")).toBe(false);
  // 没有提交按钮 / 没有撤销按钮
  expect(app.shows("id:submit-btn")).toBe(false);
  const undos = app.shows("label:撤销这条记录");
  expect(undos).toBe(false);
  // 能看到全校监督员的记录
  await app.waitFor("走廊追逐");
  expect(app.texts().join()).toContain("主动问好");
  // 登录成功提示（不再提示“非监督员身份”）
  expect(app.texts().join()).toContain("登录成功");
});

test("管理员「记录查询」：默认本周请求 /api/records，并可按年级筛选重新请求", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  const recReqs = () => app.requests().filter((r: any) => r.url.includes("/api/records"));
  expect(recReqs().length).toBeGreaterThan(0);
  const firstUrl = recReqs()[0].url;
  expect(firstUrl).toContain("from=");
  expect(firstUrl).toContain("to=");

  // 选年级（下拉）→ 重新查询带 grade_id
  const before = recReqs().length;
  await app.press("id:records-grade");
  await app.press("role:option[一年级]");
  await app.press("id:records-search");
  await app.waitUntil(() => recReqs().length > before);
  expect(recReqs().at(-1)!.url).toContain("grade_id=1");

  // 类型 Segmented：扣分
  const before2 = recReqs().length;
  await app.press("id:records-type-subtract");
  await app.press("id:records-search");
  await app.waitUntil(() => recReqs().length > before2);
  expect(recReqs().at(-1)!.url).toContain("type=subtract");
});

test("管理员「统计」：能看到年级组排名与教师加减分排名", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  await app.press("统计");
  await app.waitFor("周/月统计");
  await app.waitFor("一年级排名");
  const texts = app.texts().join();
  expect(texts).toContain("1班");
  expect(texts).toContain("教师加减分排名");
  expect(texts).toContain("王老师");

  const statsReqs = app.requests().filter((r: any) => r.url.includes("/api/stats/summary"));
  expect(statsReqs.length).toBeGreaterThan(0);
  expect(statsReqs[0].url).toContain("from=");
  expect(statsReqs[0].url).toContain("to=");
});

test("管理员「统计」：改日期后按新区间查询（恢复本周可回到本周）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);
  await app.press("统计");
  await app.waitFor("周/月统计");

  const statsReqs = () => app.requests().filter((r: any) => r.url.includes("/api/stats/summary"));
  const before = statsReqs().length;
  await app.clear("id:stats-from");
  await app.type("id:stats-from", "2026-12-01");
  await app.clear("id:stats-to");
  await app.type("id:stats-to", "2026-12-07");
  await app.press("id:stats-run");
  await app.waitUntil(() => statsReqs().length > before);
  expect(statsReqs().at(-1)!.url).toContain("from=2026-12-01");
  expect(statsReqs().at(-1)!.url).toContain("to=2026-12-07");

  // 恢复本周 → 再次查询
  const before2 = statsReqs().length;
  await app.press("id:stats-reset");
  await app.waitUntil(() => statsReqs().length > before2);
  expect(statsReqs().at(-1)!.url).not.toContain("from=2026-12-01");
});

test("管理员只读：没有录入入口，也不能提交 / 撤销（无写请求）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  // 记录查询页没有提交按钮；统计页也没有
  expect(app.shows("id:submit-btn")).toBe(false);
  await app.press("统计");
  await app.waitFor("周/月统计");
  expect(app.shows("id:submit-btn")).toBe(false);

  // 全程没有发出写请求
  const writes = app.requests().filter((r: any) => r.method !== "GET");
  expect(writes.filter((w: any) => !w.url.endsWith("/api/auth/login")).length).toBe(0);
});

test("监督员（student）登录后仍是「录入 / 我的」两 Tab（回归）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: network() });
  await app.waitFor("id:account");
  await app.type("id:account", "s1001");
  await app.type("id:password", "123456");
  await app.keyboard.press("Enter");
  await app.waitFor("录入评分");
  expect(app.shows("录入")).toBe(true);
  expect(app.shows("我的")).toBe(true);
  expect(app.shows("统计")).toBe(false);
});

test("管理员同样受空闲 20 分钟自动退出（回到登录页）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork(), clock: {} });
  await loginManager(app);
  expect(app.shows("id:account")).toBe(false);

  await app.clock!.runFor(21 * 60 * 1000);
  await app.waitFor("id:account");
  expect(app.storage()["deyu.token"]).toBeUndefined();
});

// ============================================================
// 文明礼仪监督员管理员 · 「按某一天查看」（查看具体某一天的录入）
// ============================================================

test("管理员「按某一天查看」：选 2026-12-15 → /api/records 的 from/to 都是这一天，页面显示当天横幅", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  const recReqs = () => app.requests().filter((r: any) => r.url.includes("/api/records"));
  const before = recReqs().length;

  await app.clear("id:day-picker");
  await app.type("id:day-picker", "2026-12-15");
  await app.press("id:day-view");
  await app.waitUntil(() => recReqs().length > before);

  const lastUrl = recReqs().at(-1)!.url;
  expect(lastUrl).toContain("from=2026-12-15");
  expect(lastUrl).toContain("to=2026-12-15");
  // 只按这一天：不再带 周区间 的旧日期
  expect(lastUrl).not.toContain("from=2026-12-14");
  await app.waitFor("id:day-banner");
  expect(app.texts().join()).toContain("正在查看 2026-12-15 的录入");
});

test("管理员「按某一天查看」：前一天 / 后一天 逐日切换并重新查询", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  const ymdToday = (() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();
  const ymdPrev = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();
  const recReqs = () => app.requests().filter((r: any) => r.url.includes("/api/records"));

  // day 默认今天 → 按「前一天」→ 昨天
  const before = recReqs().length;
  await app.press("id:day-prev");
  await app.waitUntil(() => recReqs().length > before);
  expect(recReqs().at(-1)!.url).toContain(`from=${ymdPrev}`);
  expect(recReqs().at(-1)!.url).toContain(`to=${ymdPrev}`);
  // 横幅显示前一天
  await app.waitFor("id:day-banner");

  // 再按「后一天」回到今天
  const before2 = recReqs().length;
  await app.press("id:day-next");
  await app.waitUntil(() => recReqs().length > before2);
  expect(recReqs().at(-1)!.url).toContain(`to=${ymdToday}`);
});

test("管理员「按某一天查看」可与年级筛选叠加（同一天 + 年级）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  await app.clear("id:day-picker");
  await app.type("id:day-picker", "2026-12-15");
  await app.press("id:day-view");
  await app.waitFor("id:day-banner");

  await app.press("id:records-grade");
  await app.press("role:option[一年级]");
  const before = app.requests().filter((r: any) => r.url.includes("/api/records")).length;
  await app.press("id:records-search");
  await app.waitUntil(() => app.requests().filter((r: any) => r.url.includes("/api/records")).length > before);
  const lastUrl = app.requests().filter((r: any) => r.url.includes("/api/records")).at(-1)!.url;
  expect(lastUrl).toContain("from=2026-12-15");
  expect(lastUrl).toContain("to=2026-12-15");
  expect(lastUrl).toContain("grade_id=1");
});

test("管理员「按某一天查看」：切回「本周」后清除当天横幅", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);

  await app.clear("id:day-picker");
  await app.type("id:day-picker", "2026-12-15");
  await app.press("id:day-view");
  await app.waitFor("id:day-banner");
  expect(app.shows("id:day-banner")).toBe(true);

  await app.press("id:quick-week");
  await app.waitUntil(() => !app.shows("id:day-banner"));
  expect(app.shows("id:day-banner")).toBe(false);
});

test("管理员「统计」：点「今天」按当天区间统计（from=to=今天）", async () => {
  const app = await open("./App.tsx", { platform: "macos", network: managerNetwork() });
  await loginManager(app);
  await app.press("统计");
  await app.waitFor("周/月统计");

  const p = (n: number) => String(n).padStart(2, "0");
  const d = new Date();
  const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;

  const statsReqs = () => app.requests().filter((r: any) => r.url.includes("/api/stats/summary"));
  const before = statsReqs().length;
  await app.press("id:stats-today");
  await app.waitUntil(() => statsReqs().length > before);
  const last = statsReqs().at(-1)!.url;
  expect(last).toContain(`from=${today}`);
  expect(last).toContain(`to=${today}`);
});
