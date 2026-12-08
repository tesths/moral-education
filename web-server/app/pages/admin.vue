<template>
  <div class="space-y-5">
    <UCard variant="subtle">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-settings-2" class="size-6 text-primary" />
          <h3 class="font-semibold text-lg text-highlighted">后台管理</h3>
        </div>
      </template>

      <UTabs v-model="tab" :items="tabs" :content="false" color="primary" data-testid="admin-tabs" />

      <UAlert v-if="msg" :color="msgOk ? 'success' : 'error'" variant="soft" :title="msg" class="mt-4" />

      <!-- 用户账号 -->
      <div v-if="tab === 'users'" class="mt-4 space-y-4">
        <UCard variant="soft">
          <div class="space-y-3">
            <div class="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
              <UFormField label="账号">
                <UInput v-model="uf.account" :disabled="!!editingUserId" />
              </UFormField>
              <UFormField label="姓名"><UInput v-model="uf.name" /></UFormField>
              <UFormField label="角色">
                <USelect v-model="ufRole" :items="roleOptions" value-key="value" />
              </UFormField>
              <UFormField label="年级">
                <USelect v-model="ufGrade" :items="gradeOpts" value-key="value" />
              </UFormField>
              <UFormField v-if="!editingUserId" label="初始密码">
                <UInput v-model="uf.password" />
              </UFormField>
              <div class="flex gap-2">
                <UButton
                  :icon="editingUserId ? 'i-lucide-check' : 'i-lucide-user-plus'"
                  :label="editingUserId ? '保存修改' : '新增账号'"
                  @click="saveUser"
                />
                <UButton v-if="editingUserId" color="neutral" variant="ghost" icon="i-lucide-x" label="取消" @click="resetUserForm" />
              </div>
            </div>

            <!-- 文明礼仪监督员 · 多选年级（快捷格） -->
            <div class="border-t border-default pt-3">
              <div class="flex items-center gap-2 mb-1">
                <UIcon name="i-lucide-shield-check" class="size-4 text-primary" />
                <span class="text-sm font-medium text-highlighted">文明礼仪监督员（可勾选多个年级）</span>
              </div>
              <p class="text-xs text-muted mb-2">勾选该监督员可检查的年级；勾选多个年级即代表其可跨年级检查。不勾选则本账号不担任监督员。</p>
              <div v-if="grades.length" class="flex flex-wrap gap-x-5 gap-y-2">
                <UCheckbox
                  v-for="g in grades"
                  :key="g.id"
                  :model-value="isSupervisorGrade(g.id)"
                  :label="g.name"
                  @update:model-value="(v) => toggleSupervisorGrade(g.id, !!v)"
                />
              </div>
              <p v-else class="text-xs text-muted">暂无年级数据，请先在「年级」页添加年级。</p>
            </div>

            <!-- 多身份配置 -->
            <div class="border-t border-default pt-3">
              <div class="flex items-center justify-between mb-2">
                <span class="text-sm font-medium text-highlighted">用户身份（至少一条，勾选为主身份）</span>
                <UButton size="xs" variant="soft" icon="i-lucide-plus" label="添加身份" @click="addIdentityRow" />
              </div>
              <div v-for="(r, i) in uf.roles" :key="i" class="grid grid-cols-1 md:grid-cols-5 gap-3 items-end mb-2">
                <UFormField label="角色">
                  <USelect v-model="r.role" :items="roleOptions" value-key="value" />
                </UFormField>
                <UFormField label="年级">
                  <USelect :model-value="r.grade_id" :items="gradeOpts" value-key="value" @update:model-value="(v) => onGradePicked(r, v)" />
                </UFormField>
                <UFormField label="班级">
                  <USelect v-model="r.class_id" :items="classOptsFor(r.grade_id)" value-key="value" />
                </UFormField>
                <UFormField label="主身份">
                  <UCheckbox :model-value="r.is_primary" @update:model-value="(v) => onPrimaryPicked(i, !!v)" />
                </UFormField>
                <UButton
                  size="xs"
                  color="error"
                  variant="soft"
                  icon="i-lucide-trash-2"
                  label="删除身份"
                  :disabled="uf.roles.length <= 1"
                  @click="removeRoleRow(i)"
                />
              </div>
            </div>
          </div>
        </UCard>
        <UTable :data="users" :columns="userCols">
          <template #role-cell="{ row }">
            <UBadge color="primary" variant="subtle" size="sm">{{ ROLE_LABEL[row.original.role] }}</UBadge>
          </template>
          <template #roles-cell="{ row }">
            <div class="flex flex-wrap items-center gap-1.5">
              <template v-for="(r, idx) in (row.original.roles || [])" :key="r.id || idx">
                <span v-if="idx > 0" class="text-muted text-xs">/</span>
                <UBadge :color="r.is_primary ? 'primary' : 'neutral'" variant="subtle" size="sm">
                  {{ ROLE_LABEL[r.role] }}<template v-if="r.class_name">·{{ r.class_name }}</template><template v-else-if="r.grade_name">·{{ r.grade_name }}</template>
                </UBadge>
              </template>
              <span v-if="!row.original.roles?.length" class="text-muted text-xs">—</span>
            </div>
          </template>
          <template #active-cell="{ row }">
            <UBadge :color="row.original.active ? 'success' : 'neutral'" variant="subtle">
              {{ row.original.active ? '启用' : '停用' }}
            </UBadge>
          </template>
          <template #actions-cell="{ row }">
            <div class="flex gap-1">
              <UButton size="xs" variant="soft" icon="i-lucide-pencil" label="编辑" @click="editUser(row.original)" />
              <UButton
                size="xs"
                :color="row.original.active ? 'warning' : 'success'"
                variant="soft"
                :icon="row.original.active ? 'i-lucide-user-x' : 'i-lucide-user-check'"
                @click="toggleUser(row.original)"
              >{{ row.original.active ? '停用' : '启用' }}</UButton>
              <UButton size="xs" variant="soft" icon="i-lucide-key-round" @click="openResetPass(row.original)">重置密码</UButton>
            </div>
          </template>
        </UTable>
      </div>

      <!-- 年级 -->
      <div v-if="tab === 'grades'" class="mt-4 space-y-4">
        <UCard variant="soft">
          <div class="flex gap-3 items-end">
            <UFormField label="年级名称"><UInput v-model="gf.name" placeholder="如 高三" /></UFormField>
            <UButton icon="i-lucide-plus" @click="addGrade">新增年级</UButton>
          </div>
        </UCard>
        <UTable :data="grades" :columns="[{ accessorKey: 'name', header: '年级' }, { id: 'actions', header: '操作' }]">
          <template #actions-cell="{ row }">
            <UButton size="xs" color="error" variant="soft" icon="i-lucide-trash-2" @click="del(`/api/admin/grades/${row.original.id}`)">删除</UButton>
          </template>
        </UTable>
      </div>

      <!-- 班级 -->
      <div v-if="tab === 'classes'" class="mt-4 space-y-4">
        <UCard variant="soft">
          <div class="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
            <UFormField label="班级名称"><UInput v-model="cf.name" placeholder="如 高三1班" /></UFormField>
            <UFormField label="所属年级"><USelect v-model="cf.grade_id" :items="gradeOptsReal" value-key="value" /></UFormField>
            <UFormField label="班主任(可选)"><USelect v-model="cf.head_teacher_user_id" :items="headOpts" value-key="value" /></UFormField>
            <UFormField label="副班主任(可选)"><USelect v-model="cf.deputy_head_teacher_user_id" :items="deputyOpts" value-key="value" /></UFormField>
            <UButton icon="i-lucide-plus" @click="addClass">新增班级</UButton>
          </div>
        </UCard>
        <UTable :data="classes" :columns="[{ accessorKey: 'name', header: '班级' }, { accessorKey: 'grade_name', header: '年级' }, { accessorKey: 'head_teacher_name', header: '班主任' }, { accessorKey: 'deputy_head_teacher_name', header: '副班主任' }, { id: 'actions', header: '操作' }]">
          <template #actions-cell="{ row }">
            <UButton size="xs" color="error" variant="soft" icon="i-lucide-trash-2" @click="del(`/api/admin/classes/${row.original.id}`)">删除</UButton>
          </template>
        </UTable>
      </div>

      <!-- 扣分项模板 -->
      <div v-if="tab === 'rules'" class="mt-4 space-y-4">
        <UCard variant="soft">
          <div class="grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
            <UFormField label="名称"><UInput v-model="rf.name" /></UFormField>
            <UFormField label="类型">
              <USelect v-model="rf.type" :items="[{ label: '扣分', value: 'subtract' }, { label: '加分', value: 'add' }]" value-key="value" />
            </UFormField>
            <UFormField label="默认分值">
              <USelect
                v-model="rf.default_score"
                :items="SCORE_LEVEL_OPTIONS"
                value-key="value"
                class="w-full"
                placeholder="选择分值"
                data-testid="rule-default-score"
              />
            </UFormField>
            <UFormField label="分类"><UInput v-model="rf.category" placeholder="纪律/卫生" /></UFormField>
            <UButton
              :icon="editingRuleId ? 'i-lucide-check' : 'i-lucide-plus'"
              :label="editingRuleId ? '保存修改' : '新增扣分项'"
              @click="saveRule"
            />
            <UButton v-if="editingRuleId" color="neutral" variant="ghost" icon="i-lucide-x" label="取消" @click="cancelRuleEdit" />
          </div>
        </UCard>
        <UTable
          :data="rules"
          :columns="[{ accessorKey: 'name', header: '名称' }, { accessorKey: 'type', header: '类型' }, { accessorKey: 'default_score', header: '默认分值' }, { accessorKey: 'category', header: '分类' }, { id: 'actions', header: '操作' }]"
        >
          <template #type-cell="{ row }">
            <UBadge :color="row.original.type === 'add' ? 'success' : 'error'" variant="subtle">
              {{ row.original.type === 'add' ? '加分' : '扣分' }}
            </UBadge>
          </template>
          <template #actions-cell="{ row }">
            <div class="flex gap-1">
              <UButton size="xs" variant="soft" icon="i-lucide-pencil" label="编辑" @click="editRule(row.original)" />
              <UButton
                size="xs"
                :color="row.original.enabled ? 'warning' : 'success'"
                variant="soft"
                @click="toggleRule(row.original)"
              >{{ row.original.enabled ? '停用' : '启用' }}</UButton>
              <UButton size="xs" color="error" variant="soft" icon="i-lucide-trash-2" label="删除" @click="del(`/api/admin/rules/${row.original.id}`)" />
            </div>
          </template>
        </UTable>
      </div>

      <!-- 批量导入 -->
      <div v-if="tab === 'import'" class="mt-4 space-y-4">
        <!-- 年级/班级导入 -->
        <UCard variant="soft">
          <template #header>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2">
                <UIcon name="i-lucide-school" class="size-5 text-primary" />
                <h4 class="font-semibold text-highlighted">年级/班级导入</h4>
              </div>
              <UButton
                color="neutral"
                variant="soft"
                size="xs"
                icon="i-lucide-download"
                label="下载模板"
                to="/templates/classes-import-template.xlsx"
                target="_blank"
                download
              />
            </div>
          </template>
          <div class="space-y-3">
            <UFormField label="上传 Excel 文件" hint="首行为表头，列顺序可任意；支持 .xlsx / .xls / .csv。">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                class="block w-full text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-primary file:text-highlighted file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-primary/90"
                @change="onClassFileChange"
              />
            </UFormField>
            <p v-if="classImportFileName" class="text-xs text-muted">已选择：{{ classImportFileName }}</p>
            <p class="text-xs text-muted">
              格式说明：首行为表头，列可用「年级 / 班级 / 班主任账号」（或 grade / className / headTeacherAccount），年级、班级必填，班主任账号可留空。
            </p>
            <div v-if="classImportPreview" class="border-t border-default pt-3 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-sm text-highlighted">
                  共解析 {{ classImportPreview.items.length }} 行，其中 {{ classImportPreview.errors.length }} 行有误
                </p>
                <UButton
                  color="primary"
                  icon="i-lucide-upload"
                  label="确认导入合法行"
                  :loading="classImportBusy"
                  :disabled="classImportBusy || !classImportPreview.validRows.length"
                  @click="doImportClasses"
                />
              </div>
              <UAlert v-if="classImportPreview.errors.length" color="error" variant="soft" title="以下行校验未通过，将被跳过">
                <template #description>
                  <ul class="list-disc pl-5 space-y-1">
                    <li v-for="(e, i) in classImportPreview.errors" :key="i">{{ e }}</li>
                  </ul>
                </template>
              </UAlert>
              <UTable :data="classImportPreview.items.slice(0, 20)" :columns="classImportCols">
                <template #status-cell="{ row }">
                  <UBadge :color="row.original.status === 'error' ? 'error' : 'success'" variant="subtle" size="xs">
                    {{ row.original.status === 'error' ? row.original.errors.join('；') : '通过' }}
                  </UBadge>
                </template>
              </UTable>
              <p v-if="classImportPreview.items.length > 20" class="text-xs text-muted">仅展示前 20 行。</p>
            </div>
            <UAlert
              v-if="classImportSummary"
              :color="classImportSummaryOk ? 'success' : 'error'"
              variant="soft"
              :title="classImportSummary"
            />
          </div>
        </UCard>

        <!-- 老师账号导入 -->
        <UCard variant="soft">
          <template #header>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2">
                <UIcon name="i-lucide-users" class="size-5 text-primary" />
                <h4 class="font-semibold text-highlighted">老师账号导入</h4>
              </div>
              <UButton
                color="neutral"
                variant="soft"
                size="xs"
                icon="i-lucide-download"
                label="下载模板"
                to="/templates/users-import-template.xlsx"
                target="_blank"
                download
              />
            </div>
          </template>
          <div class="space-y-3">
            <UFormField label="上传 Excel 文件" hint="首行为表头，列顺序可任意；可只填前几组身份列。">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                class="block w-full text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-primary file:text-highlighted file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-primary/90"
                @change="onUserFileChange"
              />
            </UFormField>
            <p v-if="userImportFileName" class="text-xs text-muted">已选择：{{ userImportFileName }}</p>
            <p class="text-xs text-muted">
              格式说明：首行为表头；账号、姓名必填；新账号必须填写初始密码，已存在账号可省略密码以保留原密码；角色可写中文或英文（如 班主任 / head_teacher），身份列支持「身份1角色/身份1年级/身份1班级」至身份3，也兼容「角色1/年级1/班级1」。
            </p>
            <div v-if="userImportPreview" class="border-t border-default pt-3 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="text-sm text-highlighted">
                  共解析 {{ userImportPreview.items.length }} 行，其中 {{ userImportPreview.errors.length }} 行有误
                </p>
                <UButton
                  color="primary"
                  icon="i-lucide-upload"
                  label="确认导入合法行"
                  :loading="userImportBusy"
                  :disabled="userImportBusy || !userImportPreview.validRows.length"
                  @click="doImportUsers"
                />
              </div>
              <UAlert v-if="userImportPreview.errors.length" color="error" variant="soft" title="以下行校验未通过，将被跳过">
                <template #description>
                  <ul class="list-disc pl-5 space-y-1">
                    <li v-for="(e, i) in userImportPreview.errors" :key="i">{{ e }}</li>
                  </ul>
                </template>
              </UAlert>
              <UTable :data="userImportPreview.items.slice(0, 20)" :columns="userImportCols">
                <template #rolesText-cell="{ row }">
                  <span class="text-xs">{{ formatImportRoles(row.original.data.roles) || '—' }}</span>
                </template>
                <template #status-cell="{ row }">
                  <UBadge :color="row.original.status === 'error' ? 'error' : 'success'" variant="subtle" size="xs">
                    {{ row.original.status === 'error' ? row.original.errors.join('；') : '通过' }}
                  </UBadge>
                </template>
              </UTable>
              <p v-if="userImportPreview.items.length > 20" class="text-xs text-muted">仅展示前 20 行。</p>
            </div>
            <UAlert
              v-if="userImportSummary"
              :color="userImportSummaryOk ? 'success' : 'error'"
              variant="soft"
              :title="userImportSummary"
            />
          </div>
        </UCard>
      </div>
    </UCard>

    <!-- 重置密码弹窗 -->
    <UModal v-model:open="resetOpen" title="重置密码">
      <template #body>
        <div class="space-y-3">
              <p class="text-sm text-muted">为 <b class="text-highlighted">{{ resetTarget?.name }}</b> 设置新密码。</p>
          <UFormField label="新密码">
            <UInput v-model="resetPassword" placeholder="请输入新密码" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="ghost" @click="resetOpen = false">取消</UButton>
          <UButton :loading="resetting" @click="doResetPass">确认重置</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>

<script setup lang="ts">
import { ROLE_LABEL, ROLE_OPTIONS } from '~/composables/useAuthUtils'
import { SCORE_LEVEL_OPTIONS, validateScore } from '~/utils/score'
// xlsx（SheetJS）体积很大（约 380KB），仅在「批量导入」真正解析文件时才按需加载，
// 避免拖慢后台首屏与其它页面。

const { user, api, initFromStorage } = useAuth()
const tab = ref('users')
const tabs = [
  { label: '用户账号', value: 'users', icon: 'i-lucide-users' },
  { label: '年级', value: 'grades', icon: 'i-lucide-layers-3' },
  { label: '班级', value: 'classes', icon: 'i-lucide-school' },
  { label: '扣分项模板', value: 'rules', icon: 'i-lucide-list-checks' },
  { label: '批量导入', value: 'import', icon: 'i-lucide-file-spreadsheet' },
]
const roleOptions = ROLE_OPTIONS

const msg = ref(''); const msgOk = ref(false)
const users = ref<any[]>([]); const grades = ref<any[]>([]); const classes = ref<any[]>([]); const rules = ref<any[]>([])

interface UfRole { role: string; grade_id: any; class_id: any; is_primary: boolean }
function emptyRole(): UfRole { return { role: 'head_teacher', grade_id: 'none', class_id: 'none', is_primary: true } }

const uf = reactive<any>({
  account: '', name: '', role: 'head_teacher', grade_id: 'none', class_id: 'none', password: '',
  roles: [emptyRole()] as UfRole[],
})
const editingUserId = ref<number | null>(null)
const gf = reactive<any>({ name: '' })
const cf = reactive<any>({ name: '', grade_id: '', head_teacher_user_id: 'none', deputy_head_teacher_user_id: 'none' })
const rf = reactive<any>({ name: '', type: 'subtract', default_score: 1, category: '' })
const editingRuleId = ref<number | null>(null)

const resetOpen = ref(false)
const resetTarget = ref<any>(null)
const resetPassword = ref('')
const resetting = ref(false)

const userCols = [
  { id: 'account', accessorKey: 'account', header: '账号' },
  { id: 'name', accessorKey: 'name', header: '姓名' },
  { id: 'role', accessorKey: 'role', header: '角色' },
  { id: 'roles', accessorKey: 'roles', header: '身份' },
  { id: 'grade_name', accessorKey: 'grade_name', header: '年级' },
  { id: 'active', accessorKey: 'active', header: '状态' },
  { id: 'actions', header: '操作' },
]

const gradeOpts = computed(() => [{ label: '（无）', value: 'none' }, ...grades.value.map((g) => ({ label: g.name, value: g.id }))])
const gradeOptsReal = computed(() => grades.value.map((g) => ({ label: g.name, value: g.id })))
const teacherUsers = computed(() =>
  users.value.filter((u) => ['head_teacher', 'deputy_head_teacher'].includes(u.role) || u.roles?.some((r: any) => ['head_teacher', 'deputy_head_teacher'].includes(r.role))),
)
const headOpts = computed(() => [
  { label: '（无）', value: 'none' },
  ...teacherUsers.value.map((u) => ({ label: u.name, value: u.id })),
])
const deputyOpts = computed(() => [
  { label: '（无）', value: 'none' },
  ...teacherUsers.value.map((u) => ({ label: u.name, value: u.id })),
])

function classOptsFor(gradeId: any) {
  const list = (!gradeId || gradeId === 'none')
    ? classes.value
    : classes.value.filter((c) => String(c.grade_id) === String(gradeId))
  return [{ label: '（无）', value: 'none' }, ...list.map((c) => ({ label: c.name, value: c.id }))]
}

/** 顶部「角色/年级」快捷编辑的是主身份行，避免出现两套不一致的数据 */
function primaryRoleRow(): UfRole | undefined {
  return uf.roles.find((r) => r.is_primary) || uf.roles[0]
}
const ufRole = computed<string>({
  get: () => primaryRoleRow()?.role || uf.role,
  set: (v) => { uf.role = v; const p = primaryRoleRow(); if (p) p.role = v },
})
const ufGrade = computed<any>({
  get: () => primaryRoleRow()?.grade_id ?? uf.grade_id,
  set: (v) => { uf.grade_id = v ?? 'none'; const p = primaryRoleRow(); if (p) onGradePicked(p, v) },
})
function onGradePicked(row: UfRole, v: any) {
  row.grade_id = v ?? 'none'
  if (row.class_id && row.class_id !== 'none' && row.grade_id !== 'none') {
    const cls = classes.value.find((c) => c.id === row.class_id)
    if (!cls || String(cls.grade_id) !== String(row.grade_id)) row.class_id = 'none'
  }
}

// ---- 文明礼仪监督员（多选年级）----
// 监督员的「可检查年级」用多条 student 身份（每条绑定一个年级）表示。
// 这个格子把「勾选哪些年级」直接映射成这些 student 身份行，避免管理员逐行添加身份。

/** 当前已勾选为监督员的年级 id 列表（由 uf.roles 中 role=student 的行推导） */
const supervisorGradeIds = computed<number[]>(() =>
  uf.roles
    .filter((r: UfRole) => r.role === 'student' && r.grade_id !== 'none')
    .map((r: UfRole) => Number(r.grade_id)),
)

function toggleSupervisorGrade(gradeId: number, checked: boolean) {
  const gid = Number(gradeId)
  const idx = uf.roles.findIndex((r: UfRole) => r.role === 'student' && Number(r.grade_id) === gid)
  if (checked) {
    if (idx === -1) {
      // 先清掉「空的默认班主任占位行」，避免只建监督员时残留无效身份
      const emptyIdx = uf.roles.findIndex(
        (r: UfRole) => r.role === 'head_teacher' && r.grade_id === 'none' && r.class_id === 'none',
      )
      if (emptyIdx !== -1) uf.roles.splice(emptyIdx, 1)
      const isOnly = uf.roles.length === 0
      uf.roles.push({ role: 'student', grade_id: gid, class_id: 'none', is_primary: isOnly })
      if (!uf.roles.some((r: UfRole) => r.is_primary)) uf.roles[0].is_primary = true
    }
  } else if (idx !== -1) {
    const wasPrimary = uf.roles[idx].is_primary
    uf.roles.splice(idx, 1)
    if (uf.roles.length === 0) uf.roles.push(emptyRole())
    else if (wasPrimary) uf.roles[0].is_primary = true
  }
}

/** 监督员格子中「某年级」是否已勾选 */
function isSupervisorGrade(gradeId: any): boolean {
  return supervisorGradeIds.value.includes(Number(gradeId))
}
function onPrimaryPicked(i: number, checked: boolean) {
  if (checked) uf.roles.forEach((r, idx) => { r.is_primary = idx === i })
  else if (!uf.roles.some((r) => r.is_primary)) uf.roles[0].is_primary = true
}
function addIdentityRow() {
  uf.roles.push({ role: 'head_teacher', grade_id: 'none', class_id: 'none', is_primary: uf.roles.length === 0 })
}
function removeRoleRow(i: number) {
  if (uf.roles.length <= 1) return
  uf.roles.splice(i, 1)
  if (!uf.roles.some((r) => r.is_primary)) uf.roles[0].is_primary = true
}
function normId(v: any) { return (v === undefined || v === null || v === '' || v === 'none') ? null : Number(v) }
function rolePayload() {
  const rows = uf.roles.map((r) => ({
    role: r.role,
    grade_id: normId(r.grade_id),
    class_id: normId(r.class_id),
    is_primary: !!r.is_primary,
  }))
  if (!rows.some((r) => r.is_primary)) rows[0].is_primary = true
  return rows
}

function flash(m: string, ok = true) { msg.value = m; msgOk.value = ok; setTimeout(() => { msg.value = '' }, 2500) }

async function loadAll() {
  users.value = await api<any[]>('/api/admin/users')
  grades.value = await api<any[]>('/api/admin/grades')
  classes.value = await api<any[]>('/api/admin/classes')
  rules.value = await api<any[]>('/api/admin/rules')
}

function resetUserForm() {
  Object.assign(uf, {
    account: '', name: '', role: 'head_teacher', grade_id: 'none', class_id: 'none', password: '',
    roles: [emptyRole()],
  })
  editingUserId.value = null
}
function editUser(u: any) {
  editingUserId.value = u.id
  const roles: UfRole[] = Array.isArray(u.roles) && u.roles.length
    ? u.roles.map((r: any) => ({ role: r.role, grade_id: r.grade_id ?? 'none', class_id: r.class_id ?? 'none', is_primary: !!r.is_primary }))
    : [{ role: u.role || 'head_teacher', grade_id: u.grade_id ?? 'none', class_id: u.class_id ?? 'none', is_primary: true }]
  if (!roles.some((r) => r.is_primary)) roles[0].is_primary = true
  Object.assign(uf, {
    account: u.account,
    name: u.name,
    role: u.role,
    grade_id: u.grade_id ?? 'none',
    class_id: u.class_id ?? 'none',
    password: '',
    roles,
  })
}
async function saveUser() {
  if (!uf.name) return flash('姓名必填', false)
  if (!uf.account && !editingUserId.value) return flash('账号必填', false)
  if (!uf.roles.length) return flash('至少保留一条身份', false)
  if (!editingUserId.value && !String(uf.password || '').trim()) return flash('请设置初始密码', false)
  const primary = primaryRoleRow()!
  const body: any = {
    name: String(uf.name).trim(),
    role: primary.role,
    grade_id: normId(primary.grade_id),
    class_id: normId(primary.class_id),
    roles: rolePayload(),
  }
  try {
    if (editingUserId.value) {
      await api(`/api/admin/users/${editingUserId.value}`, { method: 'PUT', body })
      flash('✓ 已修改')
    } else {
      await api('/api/admin/users', { method: 'POST', body: { ...body, account: String(uf.account).trim(), password: uf.password } })
      flash('✓ 已新增')
    }
    resetUserForm()
    await loadAll()
  } catch (e: any) { flash(e.message, false) }
}
async function toggleUser(u: any) { await api(`/api/admin/users/${u.id}`, { method: 'PUT', body: { active: !u.active } }); await loadAll() }
function openResetPass(u: any) {
  resetTarget.value = u
  resetPassword.value = ''
  resetOpen.value = true
}
async function doResetPass() {
  if (!resetTarget.value) return
  if (!String(resetPassword.value || '').trim()) return flash('请输入新密码', false)
  resetting.value = true
  try {
    await api(`/api/admin/users/${resetTarget.value.id}`, { method: 'PUT', body: { password: resetPassword.value } })
    flash('✓ 已重置'); resetOpen.value = false
  } catch (e: any) { flash(e.message, false) } finally { resetting.value = false }
}
async function addGrade() {
  if (!gf.name) return
  try { await api('/api/admin/grades', { method: 'POST', body: { name: gf.name } }); gf.name = ''; await loadAll() } catch (e: any) { flash(e.message, false) }
}
async function addClass() {
  if (!cf.name || !cf.grade_id) return flash('班级名称和年级必填', false)
  try { await api('/api/admin/classes', { method: 'POST', body: { ...cf, head_teacher_user_id: (cf.head_teacher_user_id && cf.head_teacher_user_id !== 'none') ? cf.head_teacher_user_id : null, deputy_head_teacher_user_id: (cf.deputy_head_teacher_user_id && cf.deputy_head_teacher_user_id !== 'none') ? cf.deputy_head_teacher_user_id : null } }); cf.name = ''; await loadAll() } catch (e: any) { flash(e.message, false) }
}
function resetRuleForm() {
  Object.assign(rf, { name: '', type: 'subtract', default_score: 1, category: '' })
  editingRuleId.value = null
}
function editRule(r: any) {
  editingRuleId.value = r.id
  Object.assign(rf, { name: r.name, type: r.type, default_score: Number(r.default_score), category: r.category || '' })
}
function cancelRuleEdit() { resetRuleForm() }
async function saveRule() {
  if (!String(rf.name || '').trim()) return flash('名称必填', false)
  const scoreErr = validateScore(rf.default_score, { required: true })
  if (scoreErr) return flash(scoreErr, false)
  try {
    const body = { ...rf, name: String(rf.name).trim() }
    if (editingRuleId.value) {
      await api(`/api/admin/rules/${editingRuleId.value}`, { method: 'PUT', body })
      flash('✓ 已修改')
    } else {
      await api('/api/admin/rules', { method: 'POST', body })
      flash('✓ 已新增')
    }
    resetRuleForm()
    await loadAll()
  } catch (e: any) { flash(e.message, false) }
}
async function toggleRule(r: any) { await api(`/api/admin/rules/${r.id}`, { method: 'PUT', body: { ...r, enabled: !r.enabled } }); await loadAll() }
async function del(path: string) {
  if (!confirm('确定删除？')) return
  try { await api(path, { method: 'DELETE' }); await loadAll() } catch (e: any) { flash(e.message, false) }
}

// ===== 批量导入：全新状态与函数，不影响上方用户/年级/班级/规则 tab =====
interface ImportItem {
  line: number
  data: any
  errors: string[]
  status: 'ok' | 'error'
  [key: string]: any
}
interface ImportPreview {
  items: ImportItem[]
  validRows: any[]
  errors: string[]
}

const classImportFileName = ref('')
const userImportFileName = ref('')
const classImportPreview = ref<ImportPreview | null>(null)
const userImportPreview = ref<ImportPreview | null>(null)
const classImportBusy = ref(false)
const userImportBusy = ref(false)
const classImportSummary = ref('')
const userImportSummary = ref('')
const classImportSummaryOk = ref(true)
const userImportSummaryOk = ref(true)

const classImportCols = [
  { accessorKey: 'line', header: '行号' },
  { accessorKey: 'grade', header: '年级' },
  { accessorKey: 'className', header: '班级' },
  { accessorKey: 'headTeacherAccount', header: '班主任账号' },
  { accessorKey: 'status', header: '校验结果' },
]
const userImportCols = [
  { accessorKey: 'line', header: '行号' },
  { accessorKey: 'account', header: '账号' },
  { accessorKey: 'name', header: '姓名' },
  { accessorKey: 'password', header: '密码' },
  { accessorKey: 'rolesText', header: '身份' },
  { accessorKey: 'status', header: '校验结果' },
]

/** 角色中文标签 / 英文 key 均接受 */
const IMPORT_ROLE_MAP: Record<string, string> = {
  '班主任': 'head_teacher',
  '副班主任': 'deputy_head_teacher',
  '德育主任': 'moral_director',
  '年级主任': 'grade_director',
  '校长': 'principal',
  '超级管理员': 'admin',
  '文明礼仪监督员': 'student',
}
const IMPORT_VALID_ROLES = Object.values(IMPORT_ROLE_MAP)

/** 读取 Excel/CSV 文件为「列名 -> 值」数组，保留原始行号用于错误提示 */
async function readImportFile(file: File): Promise<Array<{ line: number; cells: Record<string, string> }>> {
  const buf = await file.arrayBuffer()
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buf, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) return []
  const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '', raw: false })
  if (!matrix.length) return []
  const header = (matrix[0] || []).map((h) => String(h ?? '').replace(/^\uFEFF/, '').replace(/\s+/g, ''))
  const rows: Array<{ line: number; cells: Record<string, string> }> = []
  for (let i = 1; i < matrix.length; i++) {
    const arr = matrix[i] || []
    if (!arr.some((v) => String(v ?? '').trim())) continue
    const cells: Record<string, string> = {}
    header.forEach((h, idx) => { if (h) cells[h] = String(arr[idx] ?? '').trim() })
    rows.push({ line: i + 1, cells })
  }
  return rows
}

/** 按别名取第一个非空单元格 */
function pickCell(cells: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const v = cells[alias]
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

function makeImportItem(line: number, data: any, errors: string[], extra: Record<string, any> = {}): ImportItem {
  return { line, data, errors, status: errors.length ? 'error' : 'ok', ...data, ...extra }
}

function buildImportPreview(items: ImportItem[]): ImportPreview {
  return {
    items,
    validRows: items.filter((it) => !it.errors.length).map((it) => it.data),
    errors: items.filter((it) => it.errors.length).map((it) => `第 ${it.line} 行：${it.errors.join('；')}`),
  }
}

function formatImportRoles(roles: any[]): string {
  return (roles || []).map((r) => {
    const label = (ROLE_LABEL as Record<string, string>)[r.role] || r.role || '未知角色'
    return label + (r.grade ? `·${r.grade}` : '') + (r.className ? `·${r.className}` : '')
  }).join(' / ')
}

function parseClassImport(rows: Array<{ line: number; cells: Record<string, string> }>) {
  classImportSummary.value = ''
  if (!rows.length) {
    classImportPreview.value = null
    return flash('未识别到数据行，请检查文件首行是否为表头', false)
  }
  const items = rows.map(({ line, cells }) => {
    const data = {
      grade: pickCell(cells, ['年级', 'grade', '年级名称']),
      className: pickCell(cells, ['班级', '班级名称', 'className', 'class']),
      headTeacherAccount: pickCell(cells, ['班主任账号', 'headTeacherAccount', '班主任']),
    }
    const errors: string[] = []
    if (!data.grade) errors.push('缺少年级')
    if (!data.className) errors.push('缺少班级')
    return makeImportItem(line, data, errors)
  })
  classImportPreview.value = buildImportPreview(items)
}

function parseUserImport(rows: Array<{ line: number; cells: Record<string, string> }>) {
  userImportSummary.value = ''
  if (!rows.length) {
    userImportPreview.value = null
    return flash('未识别到数据行，请检查文件首行是否为表头', false)
  }
  const items = rows.map(({ line, cells }) => {
    const data: any = {
      account: pickCell(cells, ['账号', 'account']),
      name: pickCell(cells, ['姓名', 'name']),
      roles: [] as any[],
    }
    const pwd = pickCell(cells, ['密码', 'password', '/password', 'password', '密码/password'])
    if (pwd) data['password'] = pwd

    for (let i = 1; i <= 3; i++) {
      const roleRaw = pickCell(cells, [`身份${i}角色`, `角色${i}`, `role${i}`])
      const grade = pickCell(cells, [`身份${i}年级`, `年级${i}`, `grade${i}`])
      const className = pickCell(cells, [`身份${i}班级`, `班级${i}`, `className${i}`, `class${i}`])
      if (!roleRaw && !grade && !className) continue
      const role = IMPORT_ROLE_MAP[roleRaw] || roleRaw
      const r: any = { role }
      if (grade) r.grade = grade
      if (className) r.className = className
      data.roles.push(r)
    }

    const errors: string[] = []
    if (!data.account) errors.push('缺少账号')
    if (!data.name) errors.push('缺少姓名')
    if (!data.roles.length) errors.push('至少填写一条身份')
    data.roles.forEach((r: any, idx: number) => {
      if (!IMPORT_VALID_ROLES.includes(r.role)) errors.push(`身份${idx + 1}角色非法：${r.role || '空'}`)
    })
    return makeImportItem(line, data, errors, { rolesText: formatImportRoles(data.roles) })
  })
  userImportPreview.value = buildImportPreview(items)
}

async function onClassFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  classImportFileName.value = file?.name || ''
  if (!file) { classImportPreview.value = null; return }
  try { parseClassImport(await readImportFile(file)) } catch (err: any) {
    classImportPreview.value = null
    flash(`读取文件失败：${err?.message || '未知错误'}`, false)
  }
}

async function onUserFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  userImportFileName.value = file?.name || ''
  if (!file) { userImportPreview.value = null; return }
  try { parseUserImport(await readImportFile(file)) } catch (err: any) {
    userImportPreview.value = null
    flash(`读取文件失败：${err?.message || '未知错误'}`, false)
  }
}

function importSummary(r: any): string {
  const warnings = Array.isArray(r?.warnings) ? r.warnings.length : 0
  const errors = Array.isArray(r?.errors) ? r.errors.length : 0
  return `导入完成：新建 ${r?.created ?? 0} 条，更新 ${r?.updated ?? 0} 条，警告 ${warnings} 条，错误 ${errors} 条`
}

async function doImportClasses() {
  const preview = classImportPreview.value
  if (!preview || !preview.validRows.length || classImportBusy.value) return
  classImportBusy.value = true
  try {
    const r = await api<any>('/api/admin/import/classes', { method: 'POST', body: { rows: preview.validRows } })
    classImportSummaryOk.value = !(Array.isArray(r?.errors) && r.errors.length)
    classImportSummary.value = importSummary(r)
    classImportFileName.value = ''
    classImportPreview.value = null
    await loadAll()
  } catch (e: any) {
    classImportSummaryOk.value = false
    classImportSummary.value = e?.message || '导入失败'
  } finally {
    classImportBusy.value = false
  }
}

async function doImportUsers() {
  const preview = userImportPreview.value
  if (!preview || !preview.validRows.length || userImportBusy.value) return
  userImportBusy.value = true
  try {
    const r = await api<any>('/api/admin/import/users', { method: 'POST', body: { rows: preview.validRows } })
    userImportSummaryOk.value = !(Array.isArray(r?.errors) && r.errors.length)
    userImportSummary.value = importSummary(r)
    userImportFileName.value = ''
    userImportPreview.value = null
    await loadAll()
  } catch (e: any) {
    userImportSummaryOk.value = false
    userImportSummary.value = e?.message || '导入失败'
  } finally {
    userImportBusy.value = false
  }
}

onMounted(async () => {
  initFromStorage()
  if (user.value?.role !== 'admin') { await navigateTo('/'); return }
  await loadAll()
})
</script>
