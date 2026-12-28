import { AgentModerationPanel } from './AgentModerationPanel';
import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, Alert } from 'react-native';
import CustomSwitch from '../components/ui/CustomSwitch';
import { randomUUID } from 'expo-crypto';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PageSection, KitButton } from '../components/page/PageKit';
import { ControlRow, PageRow } from '../components/page/PageRow';
import { agentTaskRequest } from '../services/agents.service';
import type { GrowthReport } from '../libs/agent-workspace';
import { PERMISSIONS, NEWS_TOPICS, BUILDER_ACTIONS, buildAgentPrompt, receiptText, workspaceCounts, workspaceAvailable, type BuilderAction, type AgentSettings, type WorkspaceOverview, type PlanPreview } from '../libs/agent-workspace';

import { formatCount } from '../libs/format-count';
import { errorLine } from '../libs/friendly-error';
function Settings({ wallet, agentId }: { wallet: string; agentId: string }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<AgentSettings | null>(null);
  const [open, setOpen] = useState(false);
  const settings = useQuery({ queryKey: ['agent-controls', wallet, agentId], queryFn: () => agentTaskRequest<{ settings: AgentSettings }>(wallet, { operation: 'workspace_settings', agent_id: agentId }) });
  const value = draft ?? settings.data?.settings;
  const save = useMutation({ mutationFn: () => agentTaskRequest(wallet, { operation: 'workspace_save_settings', agent_id: agentId, settings: value }), onSuccess: () => { void settings.refetch(); } });
  const change = (patch: Partial<AgentSettings>) => { if (value) setDraft({ ...value, ...patch }); save.reset(); };
  return <View style={open ? styles.group : undefined}>
    <PageRow open={open} label={t('agents.workspace.controls', 'Voice, permissions and news')} onPress={() => setOpen(!open)} />
    {open && value && <>
      <View style={styles.row}>{(['autonomous', 'approval', 'draft'] as const).map(mode => <KitButton key={mode} selected={value.mode === mode} label={t(`agents.workspace.${mode}`, { defaultValue: mode === 'autonomous' ? 'Autonomous' : mode === 'approval' ? 'Approve first' : 'Draft only' })} onPress={() => change({ mode })} />)}</View>
      {PERMISSIONS.map(([tool, label]) => <ControlRow key={tool} label={t(`agents.workspace.${tool}`, label)}><CustomSwitch accessibilityLabel={t(`agents.workspace.${tool}`, label)} value={value.permissions.includes(tool)} onValueChange={on => change({ permissions: on ? [...value.permissions, tool] : value.permissions.filter(item => item !== tool) })} /></ControlRow>)}
      <Text style={styles.text}>{t('agents.workspace.voice', 'Voice and tone')}</Text><TextInput accessibilityLabel={t('agents.workspace.voice', 'Voice and tone')} style={styles.input} value={value.voice} maxLength={1000} multiline onChangeText={voice => change({ voice })} />
      <Text style={styles.text}>{t('agents.workspace.knowledge', 'What it should know')}</Text><TextInput accessibilityLabel={t('agents.workspace.knowledge', 'What it should know')} style={styles.input} value={value.knowledge} maxLength={12000} multiline onChangeText={knowledge => change({ knowledge })} />
      <Text style={styles.text}>{t('agents.workspace.blocked', 'Blocked topics, separated by commas')}</Text><TextInput accessibilityLabel={t('agents.workspace.blocked', 'Blocked topics, separated by commas')} style={styles.input} value={value.blocked_topics.join(', ')} onChangeText={text => change({ blocked_topics: text.split(',').map(item => item.trim()).filter(Boolean) })} />
      <ControlRow label={t('agents.workspace.liveNews', 'React to the news on its own')}><CustomSwitch accessibilityLabel={t('agents.workspace.liveNews', 'React to the news on its own')} value={value.news_enabled} onValueChange={news_enabled => change({ news_enabled })} /></ControlRow>
      <View style={styles.row}>{NEWS_TOPICS.map(topic => <KitButton key={topic} selected={value.news_topics.includes(topic)} label={t(`agents.workspace.news.${topic}`, topic)} onPress={() => change({ news_topics: value.news_topics.includes(topic) ? value.news_topics.length > 1 ? value.news_topics.filter(item => item !== topic) : value.news_topics : value.news_topics.length < 3 ? [...value.news_topics, topic] : value.news_topics })} />)}</View>
      <Text style={styles.muted}>{t('agents.workspace.newsHelp', 'Up to three topics')}</Text>
      <Text style={styles.text}>{t('agents.workspace.webhook', "Discord alert webhook (optional)")}</Text><TextInput accessibilityLabel={t('agents.workspace.webhook', "Discord alert webhook (optional)")} secureTextEntry autoCapitalize="none" style={styles.input} value={value.alert_webhook} maxLength={300} onChangeText={alert_webhook => change({ alert_webhook })} />
      <Text style={styles.muted}>{t('agents.workspace.webhookHelp', "Tells you when something needs approval or fails, at most once an hour. Leave blank to turn off.")}</Text>
      <KitButton label={t('common.save', 'Save')} disabled={save.isPending} onPress={() => save.mutate()} />
      {save.isSuccess && <Text accessibilityRole="alert" style={styles.text}>{t('agents.workspace.saved', 'Settings saved.')}</Text>}
    </>}
    {(save.error || settings.error) && <Text accessibilityRole="alert" style={styles.error}>{(save.error || settings.error)?.message}</Text>}
  </View>;
}

export function AgentWorkspacePanel({ wallet }: { wallet: string }) {
  const client = useQueryClient();
  const capability = useQuery({
    queryKey: ['agent-workspace-capabilities', wallet],
    queryFn: async () => {
      try {
        return await agentTaskRequest<{ workspace: boolean; version: number }>(wallet, { operation: 'workspace_capabilities' });
      } catch {
        // Production may still run the older function, or its migration may
        // not be available yet. Existing agent/task controls remain mounted.
        // Once it did answer, a refresh that fails keeps the workspace.
        return client.getQueryData<{ workspace: boolean; version: number }>(['agent-workspace-capabilities', wallet]) ?? null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });
  return workspaceAvailable(capability.data) ? <AgentWorkspaceContent wallet={wallet} /> : null;
}

function AgentWorkspaceContent({ wallet }: { wallet: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [selected, setSelected] = useState('');
  const [prompt, setPrompt] = useState('');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [published, setPublished] = useState(false);
  const [requestId, setRequestId] = useState(randomUUID);
  const [history, setHistory] = useState(false);
  const [filter, setFilter] = useState('all');
  const [action, setAction] = useState<BuilderAction>('post');
  const [topic, setTopic] = useState('');
  const [cadence, setCadence] = useState('daily');
  const overview = useQuery({ queryKey: ['agent-workspace', wallet], queryFn: () => agentTaskRequest<WorkspaceOverview>(wallet, { operation: 'workspace_overview' }) });
  const agentId = overview.data?.agents.some(agent => agent.id === selected) ? selected : overview.data?.agents[0]?.id;
  const facts = Object.entries(workspaceCounts(overview.data)).filter(([, count]) => count > 0);
  const [builder, setBuilder] = useState(false);
  const report = useMutation({ mutationFn: () => agentTaskRequest<GrowthReport>(wallet, { operation: 'workspace_report', agent_id: agentId }) });
  const refresh = () => { void overview.refetch(); client.invalidateQueries({ queryKey: ['agent-tasks', wallet] }); };
  const preview = useMutation({ mutationFn: () => agentTaskRequest<PlanPreview>(wallet, { operation: 'workspace_preview', agent_id: agentId, prompt, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
  const run = useMutation({ mutationFn: () => agentTaskRequest(wallet, { operation: 'create', agent_id: agentId, prompt, template_id: templateId, request_id: requestId, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }), onSuccess: refresh });
  const template = useMutation({ mutationFn: () => agentTaskRequest(wallet, { operation: 'workspace_save_template', agent_id: agentId, name, prompt, published }), onSuccess: refresh });
  const review = useMutation({ mutationFn: ({ id, agent, approve }: { id: string; agent: string; approve: boolean }) => agentTaskRequest(wallet, { operation: approve ? 'workspace_approve' : 'workspace_reject', agent_id: agent, receipt_id: id }), onSettled: refresh });
  const reverse = useMutation({ mutationFn: ({ id, agent }: { id: string; agent: string }) => agentTaskRequest(wallet, { operation: 'workspace_reverse', agent_id: agent, receipt_id: id }), onSettled: refresh });
  const changePrompt = (text: string) => { setPrompt(text); setTemplateId(null); setRequestId(randomUUID()); preview.reset(); run.reset(); template.reset(); };
  const receipts = overview.data?.receipts.filter(receipt => (filter === 'all' || receipt.status === filter) && (!selected || receipt.agent_id === selected)) ?? [];
  return <PageSection rows={!history}><View style={styles.panel}>
    <Text style={styles.title}>{t('agents.workspace.title', 'Agent workspace')}</Text>
    {facts.length > 0 && <Text style={styles.muted}>{facts.map(([key, count]) => `${t(`agents.workspace.count.${key}`, key)}: ${formatCount(count)}`).join(' · ')}</Text>}
    {overview.data?.alerts.map(alert => <Text key={alert.id} accessibilityRole="alert" style={styles.error}>{alert.message}</Text>)}
    <View style={styles.row}>{overview.data?.agents.map(agent => <KitButton key={agent.id} label={`@${agent.name}`} selected={agentId === agent.id} onPress={() => { setSelected(agent.id); preview.reset(); run.reset(); report.reset(); setRequestId(randomUUID()); }} />)}</View>
    {agentId && <Settings key={agentId} wallet={wallet} agentId={agentId} />}
    {agentId && <AgentModerationPanel key={`moderate-${agentId}`} wallet={wallet} agentId={agentId} refresh={refresh} />}
    <PageRow label={t('agents.workspace.growth', 'Check follower growth')} disabled={!agentId || report.isPending} onPress={() => report.mutate()} />
    {typeof report.data?.followers === 'number' && <Text style={styles.text}>{t('agents.workspace.growthResult', { defaultValue: '{{followers}} followers · {{following}} following', ...report.data })} · {report.data.follower_change == null || !report.data.previous_at ? t('agents.workspace.baseline', 'Check again later to see the change.') : t('agents.workspace.growthChange', { defaultValue: 'Follower change: {{count}} since {{time}}', count: report.data.follower_change, time: new Date(report.data.previous_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) })}</Text>}
    {report.error && <Text accessibilityRole="alert" style={styles.error}>{errorLine(report.error)}</Text>}
    <PageRow open={builder} label={t('agents.workspace.library', 'New task from a template')} onPress={() => setBuilder(!builder)} />
    {builder && <>
    <View style={styles.row}>{overview.data?.templates.filter(item => item.id !== 'growth').map(item => <KitButton key={item.id} selected={templateId === item.id} label={`${item.name}${item.published ? ' · ' + t('agents.workspace.shared', 'Shared') : ''}`} onPress={() => { changePrompt(item.prompt); setTemplateId(item.id); }} />)}</View>
    <View style={styles.row}>{BUILDER_ACTIONS.map(item => <KitButton key={item} selected={action === item} label={t(`agents.workspace.builder.${item}`, { defaultValue: item === 'news' ? 'React to news' : item === 'reply' ? 'Reply to recent posts' : item === 'curate' ? 'Like relevant posts' : 'Write a post' })} onPress={() => setAction(item)} />)}</View>
    <TextInput accessibilityLabel={t('agents.workspace.subject', 'Topic or reply style')} placeholder={t('agents.workspace.subject', 'Topic or reply style')} placeholderTextColor="#A1A1AA" style={styles.input} value={topic} maxLength={500} onChangeText={setTopic} />
    <View style={styles.row}>{(action === 'reply' ? ['once'] : action === 'curate' ? ['once', 'daily'] : ['once', 'daily', 'twice']).map(item => <KitButton key={item} selected={(action === 'reply' ? 'once' : cadence) === item} label={t(`agents.workspace.cadence.${item}`, { defaultValue: item === 'once' ? 'Once' : item === 'daily' ? 'Daily' : 'Twice daily' })} onPress={() => setCadence(item)} />)}</View>
    <KitButton variant="quiet" label={t('agents.workspace.useBuilder', 'Write it for me')} disabled={!topic.trim()} onPress={() => changePrompt(buildAgentPrompt(action, topic, cadence))} />
    <TextInput accessibilityLabel={t('agents.tasks.instructions', 'Instructions')} style={styles.input} multiline maxLength={4000} value={prompt} onChangeText={changePrompt} />
    <View style={styles.row}><KitButton label={t('agents.workspace.simulate', 'Try it')} disabled={!agentId || !prompt.trim() || preview.isPending} onPress={() => preview.mutate()} /><KitButton variant="quiet" label={t('agents.tasks.run', 'Run task')} disabled={!agentId || !prompt.trim() || run.isPending || run.isSuccess} onPress={() => run.mutate()} /></View>
    {preview.data && <View style={styles.card}><Text style={styles.text}>{preview.data.plan.summary}</Text><Text style={styles.muted}>{preview.data.message}</Text>{preview.data.checks.map((check, index) => <Text key={index} style={styles.text}>{t(`agents.workspace.${check.tool}`, check.tool)} · {check.audience} · {check.permission ?? t('agents.workspace.allowed', 'Allowed')}</Text>)}</View>}
    {run.isSuccess && <Text accessibilityRole="alert" style={styles.text}>{t('agents.tasks.queued', 'Task queued.')}</Text>}
    {preview.data?.draft && <Text selectable style={styles.text}>{preview.data.draft}</Text>}
    {!!prompt.trim() && <>
    <TextInput accessibilityLabel={t('agents.workspace.templateName', 'Template name')} placeholder={t('agents.workspace.templateName', 'Template name')} placeholderTextColor="#A1A1AA" style={styles.input} value={name} maxLength={80} onChangeText={setName} />
    <ControlRow label={t('agents.workspace.share', 'Share this template with other Agents users')}><CustomSwitch accessibilityLabel={t('agents.workspace.share', 'Share this template with other Agents users')} value={published} onValueChange={setPublished} /></ControlRow>
    <KitButton variant="quiet" label={t('agents.workspace.saveTemplate', 'Save template')} disabled={!name.trim() || !prompt.trim() || template.isPending || template.isSuccess} onPress={() => template.mutate()} />
    </>}
    {template.isSuccess && <Text style={styles.text}>{t('agents.workspace.templateSaved', 'Template saved.')}</Text>}
    </>}
    <PageRow open={history} label={t('agents.workspace.history', 'Drafts and history')} onPress={() => setHistory(!history)} />
    {history && <><View style={styles.row}>{['all', 'draft', 'approval', 'succeeded', 'failed', 'uncertain', 'blocked', 'rejected'].map(status => <KitButton key={status} selected={filter === status} label={t(`agents.workspace.status.${status}`, status)} onPress={() => setFilter(status)} />)}</View>
      {receipts.some(receipt => receipt.reversal) && <Text style={styles.muted}>{t('agents.workspace.reversalHelp', "Undo hides posts, deletes comments for good, and takes back likes and follows. Views, sent notifications and mints can't be undone.")}</Text>}
      {!receipts.length && <Text style={styles.muted}>{t('agents.workspace.empty', 'No matching activity yet.')}</Text>}
      {receipts.map(receipt => <View key={receipt.id} style={styles.card}><Text style={styles.text}>{t(`agents.workspace.${receipt.tool}`, receipt.tool)} · {t(`agents.workspace.status.${receipt.status}`, receipt.status)}</Text><Text style={styles.muted}>{new Date(receipt.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text><Text selectable style={styles.text}>{receiptText(receipt.arguments)}</Text>{receipt.result?.error && <Text style={styles.error}>{receipt.result.error}</Text>}{receipt.reversal && <KitButton variant="quiet" label={receipt.reversal} disabled={reverse.isPending} onPress={() => Alert.alert(receipt.reversal!, t('agents.workspace.confirmCorrection', "This changes the published activity. Comment deletion cannot be undone."), [{ text: 'Cancel', style: 'cancel' }, { text: 'Confirm', style: 'destructive', onPress: () => reverse.mutate({ id: receipt.id, agent: receipt.agent_id }) }])} />}{receipt.rollback_status && <Text style={styles.muted}>{t('agents.workspace.correction', 'Correction')}: {receipt.rollback_status}</Text>}{receipt.alert_delivery && <Text style={styles.muted}>{t('agents.workspace.alert', 'Alert')}: {receipt.alert_delivery}</Text>}{['draft', 'approval'].includes(receipt.status) && <View style={styles.row}><KitButton label={t('agents.workspace.approve', 'Approve')} disabled={review.isPending} onPress={() => review.mutate({ id: receipt.id, agent: receipt.agent_id, approve: true })} /><KitButton variant="quiet" label={t('agents.workspace.reject', 'Reject')} disabled={review.isPending} onPress={() => review.mutate({ id: receipt.id, agent: receipt.agent_id, approve: false })} /></View>}</View>)}
    </>}
    {[overview.error, preview.error, run.error, template.error, review.error, reverse.error].filter(Boolean).map((error, index) => <Text key={index} accessibilityRole="alert" style={styles.error}>{errorLine(error)}</Text>)}
  </View></PageSection>;
}
const styles = StyleSheet.create({
  panel: { gap: 8 }, title: { color: '#fff', fontSize: 17, fontWeight: '600' }, text: { color: '#fff', fontSize: 14, lineHeight: 21 }, muted: { color: '#D4D4D8', fontSize: 12, lineHeight: 18 }, error: { color: '#fca5a5', fontSize: 13 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }, group: { gap: 10 }, card: { paddingTop: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)' }, input: { minHeight: 52, color: '#fff', padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, textAlignVertical: 'top' },
});
