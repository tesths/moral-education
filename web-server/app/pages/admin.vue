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

      <!-- 教师账号 / 学生账号 -->
      <div v-if="tab === 'teachers' || tab === 'students'" class="mt-4 space-y-4">
        <UCard variant="soft" data-testid="user-form-card">
          <div class="space-y-4">
            <div class="flex items-center gap-2">
              <UIcon :name="editingUserId ? 'i-lucide-user-cog' : (isStudentTab ? 'i-lucide-graduation-cap' : 'i-lucide-user-plus')" class="size-5 text-primary" />
              <h4 class="font-semibold text-highlighted">
                {{ editingUserId ? (isStudentTab ? '编辑学生账号' : '编辑教师账号') : (isStudentTab ? '新增学生账号' : '新增教师账号') }}
              </h4>
              <UBadge v-if="editingUserId" color="primary" variant="subtle" size="sm">{{ uf.name || uf.account }}</UBadge>
            </div>

            <!-- 基本信息 -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <UFormField :label="isStudentTab ? '登录账号' : '工号'">
                <UInput v-model="uf.account" :disabled="!!editingUserId" :placeholder="isStudentTab ? '登录账号（拼音）' : '工号'" />
              </UFormField>
              <UFormField label="姓名"><UInput v-model="uf.name" placeholder="真实姓名" /></UFormField>
              <UFormField v-if="!editingUserId" label="初始密码">
                <UInput v-model="uf.password" placeholder="至少 6 位" />
              </UFormField>
              <UFormField v-else label="密码">
                <div class="text-xs text-muted py-2">如需改密码，请用列表里的「重置密码」</div>
              </UFormField>
            </div>

            <!-- 教师：身份卡片列表 -->
            <div v-if="!isStudentTab" class="border-t border-default pt-3">
              <div class="flex items-center justify-between mb-2">
                <div>
                  <span class="text-sm font-medium text-highlighted">教师身份</span>
                  <span class="text-xs text-muted ml-2">至少一条；点右侧 ⭐ 设为主身份（登录后默认进入的身份）</span>
                </div>
                <UButton size="xs" variant="soft" icon="i-lucide-plus" label="添加身份" @click="addIdentityRow" />
              </div>

              <div class="space-y-2">
                <div
                  v-for="row in identityCards"
                  :key="row.index"
                  class="rounded-lg border border-default bg-default p-3"
                  :class="row.r.is_primary ? 'ring-1 ring-primary/40' : ''"
                >
                  <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <UFormField class="md:col-span-1" label="序号">
                      <div class="h-8 flex items-center text-sm text-muted">{{ row.index + 1 }}</div>
                    </UFormField>
                    <UFormField class="md:col-span-3" label="角色">
                      <USelect v-model="row.r.role" :items="roleOptions" value-key="value" />
                    </UFormField>
                    <UFormField v-if="roleNeedsGrade(row.r.role)" class="md:col-span-3" label="年级">
                      <USelect :model-value="row.r.grade_id" :items="gradeOpts" value-key="value" @update:model-value="(v) => onGradePicked(row.r, v)" />
                    </UFormField>
                    <UFormField v-if="roleNeedsClass(row.r.role)" class="md:col-span-3" label="班级">
                      <USelect v-model="row.r.class_id" :items="classOptsFor(row.r.grade_id)" value-key="value" />
                    </UFormField>
                    <div class="md:col-span-2 flex items-center justify-end gap-1">
                      <UButton
                        size="xs"
                        :color="row.r.is_primary ? 'primary' : 'neutral'"
                        :variant="row.r.is_primary ? 'soft' : 'ghost'"
                        :icon="row.r.is_primary ? 'i-lucide-star' : 'i-lucide-star-off'"
                        :title="row.r.is_primary ? '主身份' : '设为主身份'"
                        @click="onPrimaryPicked(row.index, true)"
                      >{{ row.r.is_primary ? '主身份' : '设为主' }}</UButton>
                      <UButton
                        size="xs"
                        color="error"
                        variant="ghost"
                        icon="i-lucide-trash-2"
                        :disabled="uf.roles.length <= 1"
                        @click="removeRoleRow(row.index)"
                      />
                    </div>
                  </div>
                  <p v-if="roleHint(row.r.role)" class="text-xs text-muted mt-1 ml-1">{{ roleHint(row.r.role) }}</p>
                </div>
              </div>
            </div>

            <!-- 学生：文明礼仪监督员授权（多选年级） -->
            <div v-else class="border-t border-default pt-3">
              <!-- 学生账号类型：文明礼仪监督员（可录入） / 文明礼仪监督员管理员（只读，只能查） -->
              <div class="flex flex-wrap items-center gap-2 mb-2" data-testid="student-kind">
                <span class="text-sm font-medium text-highlighted">账号类型</span>
                <UButton
                  size="xs"
                  :variant="!isSupervisorManagerAccount ? 'solid' : 'soft'"
                  :color="!isSupervisorManagerAccount ? 'primary' : 'neutral'"
                  data-testid="student-kind-supervisor"
                  @click="setStudentKind('student')"
                >文明礼仪监督员</UButton>
                <UButton
                  size="xs"
                  :variant="isSupervisorManagerAccount ? 'solid' : 'soft'"
                  :color="isSupervisorManagerAccount ? 'primary' : 'neutral'"
                  data-testid="student-kind-manager"
                  @click="setStudentKind('supervisor_manager')"
                >文明礼仪监督员管理员</UButton>
              </div>

              <template v-if="isSupervisorManagerAccount">
                <p class="text-xs text-muted mb-1">
                  文明礼仪监督员管理员：可查看「记录查询」「周/月统计」，<b class="text-highlighted">只能查看</b>（不能录入、不能撤销）。
                </p>
              </template>
              <template v-else>
                <div class="flex items-center gap-2 mb-1">
                  <UIcon name="i-lucide-shield-check" class="size-4 text-primary" />
                  <span class="text-sm font-medium text-highlighted">授权年级</span>
                  <UBadge v-if="supervisorGradeIds.length" color="primary" variant="subtle" size="sm">已授权 {{ supervisorGradeIds.length }} 个年级</UBadge>
                </div>
                <p class="text-xs text-muted mb-2">学生账号即「文明礼仪监督员」：勾选该学生可检查的年级，可勾多个。</p>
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
              </template>
            </div>

            <div class="flex items-center gap-2 border-t border-default pt-3">
              <UButton
                :icon="editingUserId ? 'i-lucide-check' : 'i-lucide-user-plus'"
                :label="editingUserId ? '保存修改' : (isStudentTab ? '新增学生账号' : '新增教师账号')"
                @click="saveUser"
              />
              <UButton v-if="editingUserId" color="neutral" variant="ghost" icon="i-lucide-x" label="取消" @click="resetUserForm" />
            </div>
          </div>
        </UCard>

        <!-- 列表筛选 -->
        <div class="flex flex-wrap items-end gap-3">
          <UFormField label="搜索" class="min-w-[200px]">
            <UInput v-model="listFilter.keyword" icon="i-lucide-search" :placeholder="isStudentTab ? '登录账号 / 姓名' : '工号 / 姓名'" class="w-full" />
          </UFormField>
          <UFormField v-if="!isStudentTab" label="角色" class="min-w-[140px]">
            <USelect v-model="listFilter.role" :items="roleFilterOptions" value-key="value" class="w-full" />
          </UFormField>
          <UFormField :label="isStudentTab ? '授权年级' : '年级'" class="min-w-[130px]">
            <USelect v-model="listFilter.grade_id" :items="gradeFilterOptions" value-key="value" class="w-full" />
          </UFormField>
          <UFormField label="状态" class="min-w-[110px]">
            <USelect v-model="listFilter.active" :items="activeFilterOptions" value-key="value" class="w-full" />
          </UFormField>
          <UButton v-if="hasListFilter" color="neutral" variant="ghost" icon="i-lucide-x" label="清空筛选" @click="resetListFilter" />
          <span class="text-sm text-muted ml-auto">共 {{ filteredUsers.length }} / {{ visibleUsers.length }} 条</span>
        </div>

        <UTable :data="filteredUsers" :columns="userCols">
          <template #role-cell="{ row }">
            <span class="font-medium inline-flex items-center text-xs px-2 py-1 gap-1 rounded-md" :class="roleBadgeClass(row.original.role)">{{ ROLE_LABEL[row.original.role] }}</span>
          </template>
          <template #roles-cell="{ row }">
            <div class="flex flex-wrap items-center gap-1.5">
              <template v-for="(r, idx) in sortedRoles(row.original)" :key="r.id || idx">
                <span
                  class="font-medium inline-flex items-center text-xs px-2 py-1 gap-1 rounded-md"
                  :class="r.is_primary ? roleBadgeSolidClass(r.role) : roleBadgeClass(r.role)"
                  :title="r.is_primary ? '主身份' : ''"
                >
                  {{ ROLE_LABEL[r.role] }}<template v-if="r.class_name">·{{ r.class_name }}</template><template v-else-if="r.grade_name">·{{ r.grade_name }}</template>
                </span>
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
              <UButton size="xs" color="error" variant="soft" icon="i-lucide-trash-2" label="删除" @click="delUser(row.original)">删除</UButton>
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
const tab = ref('teachers')
/** 全部 Tab 定义；hidden:true 的 Tab 不在界面显示，但内容与逻辑保留，未来把 hidden 去掉即可恢复 */
const allTabs = [
  { label: '教师账号', value: 'teachers', icon: 'i-lucide-users' },
  { label: '学生账号', value: 'students', icon: 'i-lucide-graduation-cap' },
  { label: '年级', value: 'grades', icon: 'i-lucide-layers-3' },
  { label: '班级', value: 'classes', icon: 'i-lucide-school' },
  { label: '扣分项模板', value: 'rules', icon: 'i-lucide-list-checks' },
  // 批量导入：功能与内容保留，暂隐藏（去掉 hidden 即可恢复）
  { label: '批量导入', value: 'import', icon: 'i-lucide-file-spreadsheet', hidden: true },
]
const tabs = computed(() => allTabs.filter((t) => !(t as any).hidden))
/** 教师身份可选角色（学生/监督员不放这里，学生账号用独立 Tab） */
const teacherRoleOptions = ROLE_OPTIONS.filter((o) => o.value !== 'student' && o.value !== 'supervisor_manager')
const roleOptions = teacherRoleOptions
/** 当前是否处于「学生账号」Tab */
const isStudentTab = computed(() => tab.value === 'students')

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
  { id: 'active', accessorKey: 'active', header: '状态' },
  { id: 'actions', header: '操作' },
]

/**
 * 不同身份统一用红色系、以深浅区分（直接用 Tailwind 类，避免依赖主题色别名）。
 * 副身份用浅红底，主身份用同色号更深/实心，强调「主身份」。
 */
const ROLE_BADGE_CLASS: Record<string, string> = {
  admin: 'bg-red-100 text-red-800 ring-1 ring-inset ring-red-200',
  principal: 'bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-200',
  moral_director: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200',
  grade_director: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
  head_teacher: 'bg-red-200 text-red-900 ring-1 ring-inset ring-red-300',
  deputy_head_teacher: 'bg-rose-200 text-rose-900 ring-1 ring-inset ring-rose-300',
  student: 'bg-red-100 text-rose-700 ring-1 ring-inset ring-rose-200',
  supervisor_manager: 'bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200',
}
function roleBadgeClass(role: string): string {
  return ROLE_BADGE_CLASS[role] || 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200'
}
/** 主身份：同色系更深/实心红，强调 */
const ROLE_BADGE_SOLID_CLASS: Record<string, string> = {
  admin: 'bg-red-800 text-white ring-1 ring-inset ring-red-800',
  principal: 'bg-rose-700 text-white ring-1 ring-inset ring-rose-700',
  moral_director: 'bg-red-600 text-white ring-1 ring-inset ring-red-600',
  grade_director: 'bg-rose-500 text-white ring-1 ring-inset ring-rose-500',
  head_teacher: 'bg-red-500 text-white ring-1 ring-inset ring-red-500',
  deputy_head_teacher: 'bg-rose-400 text-white ring-1 ring-inset ring-rose-400',
  student: 'bg-red-700 text-white ring-1 ring-inset ring-red-700',
  supervisor_manager: 'bg-rose-600 text-white ring-1 ring-inset ring-rose-600',
}
function roleBadgeSolidClass(role: string): string {
  return ROLE_BADGE_SOLID_CLASS[role] || 'bg-red-600 text-white'
}

/** 取某条身份对应的年级 id（优先 grade_id，否则按班级反推；校级返回 null） */
function roleGradeId(r: any): number | null {
  if (r.grade_id != null && r.grade_id !== 'none') return Number(r.grade_id)
  if (r.class_id != null && r.class_id !== 'none') {
    const cls = classes.value.find((c) => String(c.id) === String(r.class_id))
    if (cls) return Number(cls.grade_id)
  }
  return null
}
/** 同班内的角色先后：班主任 → 副班主任 → 其他（用于「列表行」排序） */
const ROLE_RANK: Record<string, number> = {
  head_teacher: 0,
  deputy_head_teacher: 1,
}
function roleRank(role: string): number {
  return ROLE_RANK[role] ?? 9
}
/**
 * 同一个人「身份」列内部的显示顺序：
 *   德育主任 → 年级主任 → 班主任 固定在前；其余角色（副班主任/校长/管理员等）放最后，内部不再细分。
 */
const ROLE_DISPLAY_ORDER: Record<string, number> = {
  moral_director: 0,
  grade_director: 1,
  head_teacher: 2,
}
function roleDisplayRank(role: string): number {
  return ROLE_DISPLAY_ORDER[role] ?? 9
}
/**
 * 同一个人「身份」列的显示顺序：先德育主任 → 年级主任 → 班主任，其余角色排最后；
 * 同序内主身份优先，再按原顺序稳定排列。
 */
function sortedRoles(u: any): any[] {
  const roles = Array.isArray(u?.roles) ? u.roles : []
  return roles
    .map((r: any, i: number) => ({ r, i, dr: roleDisplayRank(r.role) }))
    .sort((a, b) => {
      if (a.dr !== b.dr) return a.dr - b.dr
      if (!!a.r.is_primary !== !!b.r.is_primary) return a.r.is_primary ? -1 : 1
      return a.i - b.i
    })
    .map((x) => x.r)
}

const gradeOpts = computed(() => [{ label: '（无）', value: 'none' }, ...grades.value.map((g) => ({ label: g.name, value: g.id }))])
const gradeOptsReal = computed(() => grades.value.map((g) => ({ label: g.name, value: g.id })))

/** 学生账号 tab 里的身份：文明礼仪监督员（student）或 文明礼仪监督员管理员（supervisor_manager，只读） */
const STUDENT_ACCOUNT_ROLES = ['student', 'supervisor_manager']
/** 是否为「学生账号」：其全部身份均为 student / supervisor_manager；无任何教师身份 */
function isStudentAccount(u: any): boolean {
  const roles = Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role }]
  return roles.every((r: any) => STUDENT_ACCOUNT_ROLES.includes(r.role))
}
/** 教师账号列表 / 学生账号列表（两个 Tab 各自只显示对应类型） */
const teacherAccounts = computed(() => users.value.filter((u) => !isStudentAccount(u)))
const studentAccounts = computed(() => users.value.filter((u) => isStudentAccount(u)))
/** 当前 Tab 对应的列表 */
const visibleUsers = computed(() => (tab.value === 'students' ? studentAccounts.value : teacherAccounts.value))

/**
 * 整个列表的行排序（与身份列一致的「按班级」口径）：
 *  - 有班级的人：按班级（年级→班号）升序，同班内 班主任 在副班主任 之前；
 *  - 没有班级但带年级的人（如纯年级主任）：排在带班级的之后，按年级升序；
 *  - 校级 / 学生：再往后（学生按登录账号）。
 */
function userSortKey(u: any): { grp: number; g: number; cid: number; rr: number } {
  const roles = Array.isArray(u?.roles) && u.roles.length ? u.roles : [{ role: u.role, grade_id: u.grade_id, class_id: u.class_id }]
  // 找该用户「最靠前」的带班级身份
  const classRoles = roles.filter((r: any) => r.class_id != null && r.class_id !== 'none')
  if (classRoles.length) {
    const best = classRoles
      .map((r: any) => ({ cid: Number(r.class_id), rr: roleRank(r.role) }))
      .sort((a: any, b: any) => (a.cid - b.cid) || (a.rr - b.rr))[0]
    const cls = classes.value.find((c) => String(c.id) === String(best.cid))
    return { grp: 0, g: cls ? Number(cls.grade_id) : Number.MAX_SAFE_INTEGER, cid: best.cid, rr: best.rr }
  }
  // 无班级：看是否有年级
  const gids = roles.map((r: any) => roleGradeId(r)).filter((g: any) => g != null) as number[]
  if (gids.length) return { grp: 1, g: Math.min(...gids), cid: Number.MAX_SAFE_INTEGER, rr: 9 }
  // 校级 / 学生
  return { grp: 2, g: Number.MAX_SAFE_INTEGER, cid: Number.MAX_SAFE_INTEGER, rr: 9 }
}
const sortedVisibleUsers = computed(() => {
  return [...visibleUsers.value].sort((a, b) => {
    const ka = userSortKey(a), kb = userSortKey(b)
    if (ka.grp !== kb.grp) return ka.grp - kb.grp
    if (ka.g !== kb.g) return ka.g - kb.g
    if (ka.cid !== kb.cid) return ka.cid - kb.cid
    if (ka.rr !== kb.rr) return ka.rr - kb.rr
    return String(a.account).localeCompare(String(b.account))
  })
})

// ---- 列表筛选（教师 / 学生账号共用一套，切换 Tab 时自动清空）----
const listFilter = reactive<{ keyword: string; role: string; grade_id: any; active: string }>({
  keyword: '', role: 'all', grade_id: 'all', active: 'all',
})
const roleFilterOptions = computed(() => [
  { label: '全部角色', value: 'all' },
  ...teacherRoleOptions.map((o) => ({ label: o.label, value: o.value })),
])
const gradeFilterOptions = computed(() => [
  { label: isStudentTab.value ? '全部年级' : '全部年级', value: 'all' },
  ...grades.value.map((g) => ({ label: g.name, value: g.id })),
])
const activeFilterOptions = [
  { label: '全部状态', value: 'all' },
  { label: '启用', value: 'active' },
  { label: '停用', value: 'inactive' },
]
const hasListFilter = computed(() =>
  !!listFilter.keyword.trim() || listFilter.role !== 'all' || listFilter.grade_id !== 'all' || listFilter.active !== 'all',
)
function resetListFilter() {
  listFilter.keyword = ''; listFilter.role = 'all'; listFilter.grade_id = 'all'; listFilter.active = 'all'
}
/** 一条用户身份是否涉及某年级（教师：主/副身份带 grade_id 或班级属该年级；学生：授权年级含该年级） */
function userHasGrade(u: any, gradeId: number): boolean {
  const roles = Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role, grade_id: u.grade_id }]
  for (const r of roles) {
    if (r.grade_id != null && Number(r.grade_id) === gradeId) return true
    if (r.class_id != null) {
      const cls = classes.value.find((c) => String(c.id) === String(r.class_id))
      if (cls && Number(cls.grade_id) === gradeId) return true
    }
  }
  return false
}
const filteredUsers = computed(() => {
  const kw = listFilter.keyword.trim().toLowerCase()
  const gradeId = listFilter.grade_id === 'all' ? null : Number(listFilter.grade_id)
  return sortedVisibleUsers.value.filter((u) => {
    if (kw && !(`${u.account}`.toLowerCase().includes(kw) || `${u.name}`.toLowerCase().includes(kw))) return false
    if (listFilter.role !== 'all') {
      const roles = Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role }]
      if (!roles.some((r: any) => r.role === listFilter.role)) return false
    }
    if (gradeId != null && !userHasGrade(u, gradeId)) return false
    if (listFilter.active === 'active' && !u.active) return false
    if (listFilter.active === 'inactive' && u.active) return false
    return true
  })
})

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
  // 班主任/副班主任：必须先选年级，班级下拉只列该年级的班级
  const list = (!gradeId || gradeId === 'none')
    ? []
    : classes.value.filter((c) => String(c.grade_id) === String(gradeId))
  return [{ label: gradeId && gradeId !== 'none' ? '（请选择班级）' : '（请先选年级）', value: 'none' }, ...list.map((c) => ({ label: c.name, value: c.id }))]
}

/** 主身份行（只用于提交时取 role/grade_id/class_id 冗余列） */
function primaryRoleRow(): UfRole | undefined {
  return uf.roles.find((r) => r.is_primary) || uf.roles[0]
}

/** 普通身份卡片：过滤掉 student（监督员由独立的多选授权卡片承载），保留原始下标用于删除/设主 */
const identityCards = computed<Array<{ r: UfRole; index: number }>>(() =>
  uf.roles
    .map((r: UfRole, index: number) => ({ r, index }))
    .filter((row) => row.r.role !== 'student'),
)

/** 角色是否需要选年级 / 班级（前端联动，与后端 roleValidation 保持一致）
 *  - 年级主任：只选年级
 *  - 班主任/副班主任：先选年级，再选班级（班级按年级过滤） */
function roleNeedsGrade(role: string): boolean {
  return role === 'grade_director' || role === 'head_teacher' || role === 'deputy_head_teacher'
}
function roleNeedsClass(role: string): boolean {
  return role === 'head_teacher' || role === 'deputy_head_teacher'
}
/** 角色约束提示文案 */
function roleHint(role: string): string {
  switch (role) {
    case 'admin': case 'principal': case 'moral_director':
      return '校级身份，无需绑定年级/班级'
    case 'supervisor_manager':
      return '可查看所有文明礼仪监督员的录入情况（只读）'
    case 'grade_director':
      return '需绑定一个年级（可管理本年级全部班级）'
    case 'head_teacher': case 'deputy_head_teacher':
      return '先选年级，再选该年级下的班级'
    default:
      return ''
  }
}

/** 监督员身份是否为主身份 */
const supervisorPrimary = computed<boolean>(() =>
  uf.roles.some((r: UfRole) => r.role === 'student' && r.is_primary),
)
/** 把监督员（第一条 student 身份）设为主身份 */
function makeSupervisorPrimary() {
  const idx = uf.roles.findIndex((r: UfRole) => r.role === 'student')
  if (idx !== -1) onPrimaryPicked(idx, true)
}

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

/** 学生账号 Tab 的账号类型：选中 supervisor_manager 时为 true（只读管理员账号，不绑年级） */
const isSupervisorManagerAccount = computed<boolean>(() =>
  uf.roles.some((r: UfRole) => r.role === 'supervisor_manager'),
)

/** 切换学生账号类型：文明礼仪监督员（可录入，需勾授权年级） / 文明礼仪监督员管理员（只读，只能查） */
function setStudentKind(kind: 'student' | 'supervisor_manager') {
  if (kind === 'supervisor_manager') {
    uf.roles = [{ role: 'supervisor_manager', grade_id: 'none', class_id: 'none', is_primary: true }]
  } else {
    uf.roles = [emptyRole()]
  }
}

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
/** 切换 Tab（教师/学生/年级…）时清空筛选；在教师↔学生之间还要清空表单，避免半截数据串到另一类账号 */
watch(tab, (next, prev) => {
  resetListFilter()
  const pair = ['teachers', 'students']
  if (pair.includes(next) && pair.includes(prev) && next !== prev) resetUserForm()
})
function editUser(u: any) {
  editingUserId.value = u.id
  const rawRoles = Array.isArray(u.roles) && u.roles.length
    ? u.roles.map((r: any) => ({ role: r.role, grade_id: r.grade_id ?? 'none', class_id: r.class_id ?? 'none', is_primary: !!r.is_primary }))
    : [{ role: u.role || 'head_teacher', grade_id: u.grade_id ?? 'none', class_id: u.class_id ?? 'none', is_primary: true }]
  // 兼容历史数据：班主任/副班主任身份可能只存了 class_id、没存 grade_id；
  // 这里按班级反推年级，保证「先选年级→班级」下拉能正确回显年级与班级。
  const roles: UfRole[] = rawRoles.map((r: UfRole) => {
    if ((r.role === 'head_teacher' || r.role === 'deputy_head_teacher')
      && (r.grade_id === 'none' || r.grade_id == null)
      && r.class_id && r.class_id !== 'none') {
      const cls = classes.value.find((c) => String(c.id) === String(r.class_id))
      if (cls) r.grade_id = cls.grade_id
    }
    return r
  })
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
/** 角色变化时清掉该角色用不到的年级/班级，避免把矛盾数据提交给后端（如校级身份残留年级） */
watch(
  () => uf.roles.map((r: UfRole) => r.role).join(','),
  () => {
    for (const r of uf.roles) {
      if (!roleNeedsGrade(r.role) && r.role !== 'student') r.grade_id = 'none'
      if (!roleNeedsClass(r.role)) r.class_id = 'none'
    }
  },
)

/** 提交前就地校验每条身份的必填范围，给出可读的提示（与后端 roleValidation 规则一致） */
function validateRolesBeforeSubmit(): string | null {
  if (isStudentTab.value) {
    if (isSupervisorManagerAccount.value) return null
    if (!supervisorGradeIds.value.length) return '学生账号至少勾选一个授权年级'
    return null
  }
  for (let i = 0; i < uf.roles.length; i++) {
    const r = uf.roles[i]
    if (r.role === 'grade_director' && (r.grade_id === 'none' || r.grade_id == null)) {
      return `身份 ${i + 1}（年级主任）需要选择一个年级`
    }
    if (roleNeedsClass(r.role) && (r.grade_id === 'none' || r.grade_id == null)) {
      return `身份 ${i + 1}（${ROLE_LABEL[r.role]}）请先选择年级`
    }
    if (roleNeedsClass(r.role) && (r.class_id === 'none' || r.class_id == null)) {
      return `身份 ${i + 1}（${ROLE_LABEL[r.role]}）需要选择一个班级`
    }
  }
  return null
}

async function saveUser() {
  if (!uf.name) return flash('姓名必填', false)
  if (!uf.account && !editingUserId.value) return flash(isStudentTab.value ? '登录账号必填' : '工号必填', false)
  if (!editingUserId.value && !String(uf.password || '').trim()) return flash('请设置初始密码', false)
  const roleErr = validateRolesBeforeSubmit()
  if (roleErr) return flash(roleErr, false)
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
      flash(isStudentTab.value ? '✓ 已新增学生账号' : '✓ 已新增教师账号')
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
/** 删除用户账号（教师 / 学生·文明礼仪监督员通用）。后端会拦截：自己、最后一个管理员、有录入记录者。 */
async function delUser(u: any) {
  const label = `${u.name || ''}（${u.account || ''}）`
  if (!confirm(`确定删除账号 ${label}？\n此操作不可恢复。`)) return
  try {
    await api(`/api/admin/users/${u.id}`, { method: 'DELETE' })
    if (editingUserId.value === u.id) resetUserForm()
    flash('✓ 已删除')
    await loadAll()
  } catch (e: any) { flash(e.message, false) }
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
