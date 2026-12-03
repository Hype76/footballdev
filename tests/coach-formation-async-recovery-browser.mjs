import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

if (!process.env.FORMATION_ASYNC_SCENARIO) {
  for (const scenario of ['new-from-tab', 'local-formation-denied', 'names-timeout', 'explicit-independent', 'race', 'scope', 'cache', 'cache-missing', 'restored-authority', 'restored-revoked', 'restored-denied', 'stable', 'loading-back', 'back', 'back-offline', 'fast-save', 'fast-save-no-storage', 'standalone', 'shirt-kit', 'readonly', 'panels', 'multiple', 'queue-resume', 'recover-audience', 'conflict', 'ack-refresh', 'ack-restart', 'queue-switch', 'new-board-isolation', 'account-offline', 'account-denied']) {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
      env: { ...process.env, FORMATION_ASYNC_SCENARIO: scenario },
      encoding: 'utf8',
    })
    process.stdout.write(result.stdout || '')
    process.stderr.write(result.stderr || '')
    if (result.status !== 0) process.exit(result.status || 1)
  }
  process.exit(0)
}

const rootDir = process.cwd()
const modules = path.join(rootDir, 'apps/coach-mobile/node_modules')

const entry = `
  import React from 'react'
  import { createRoot } from 'react-dom/client'
  import { View, Text } from 'react-native'
  import { CoachFormationBoard } from './apps/coach-mobile/src/CoachFormationBoard.js'

  const palette = { accent: '#057a55', accentText: '#065f46', background: '#f5f8f6', border: '#d7e5dc', danger: '#b42318', selected: '#dcfce7', selectedForeground: '#052e16', surface: '#ffffff', surfaceRaised: '#edf4ef', textMuted: '#66766d', textPrimary: '#101828', textSecondary: '#4b5f55', warning: '#b54708' }
  const scenario = ${JSON.stringify(process.env.FORMATION_ASYNC_SCENARIO || 'race')}
  window.__formationTest = {
    mode: scenario,
    boardCalls: 0,
    boardResolvers: {},
    createCalls: 0,
    formationWrites: 0,
    localDraftCalls: 0,
    lastLocalDraft: null,
    presetCalls: 0,
    publicationCalls: 0,
    saveCalls: 0,
    startingSquadCalls: 0,
    lastShared: false,
    lastSavedTitle: '',
    publishCalls: 0,
    lastMatchId: '',
    lastSavedBoardId: '',
    serverBoards: null,
    refreshFailed: false,
    serverBoard: null,
    lastOfflineFormation: null,
  }

  const matches = {
    a: { id: 'match-a', teamName: 'Team A', opponent: 'Opponent A', matchDate: '2099-09-20' },
    b: { id: 'match-b', teamName: 'Team B', opponent: 'Opponent B', matchDate: '2099-09-21' },
  }

  function App() {
    const [matchId, setMatchId] = React.useState('a')
    const [scopeId, setScopeId] = React.useState('a')
    const [revision, setRevision] = React.useState(0)
    const [visible, setVisible] = React.useState(true)
    const localMatchDraft = ['new-from-tab', 'local-formation-denied'].includes(scenario)
    const [stale, setStale] = React.useState(localMatchDraft)
    const [refreshingTeam, setRefreshingTeam] = React.useState(localMatchDraft)
    const backHandler = React.useRef(null)
    const match = matches[matchId]
    return <View>
      {scenario === 'race' || scenario === 'queue-switch' ? <button type="button" onClick={() => setMatchId('b')}>Switch to match B</button> : null}
      {scenario === 'queue-switch' ? <button type="button" onClick={() => setMatchId('a')}>Switch to match A</button> : null}
      {scenario === 'scope' ? <button type="button" onClick={() => setScopeId('b')}>Switch account and team</button> : null}
      {scenario === 'stable' ? <button type="button" onClick={() => setRevision(current => current + 1)}>Equivalent parent refresh {revision}</button> : null}
      {scenario === 'back' || scenario === 'back-offline' || scenario === 'loading-back' || scenario === 'names-timeout' || localMatchDraft ? <button type="button" onClick={() => backHandler.current?.()}>Native workspace back</button> : null}
      {localMatchDraft ? <button type="button" onClick={() => { setStale(false); setRefreshingTeam(false) }}>Finish team refresh</button> : null}
      {scenario === 'local-formation-denied' ? <button type="button" onClick={() => { setStale(true); setRefreshingTeam(true); setVisible(true) }}>Reopen new board</button> : null}
      {scenario === 'back-offline' ? <button type="button" onClick={() => setStale(true)}>Lose connection</button> : null}
      {['queue-resume', 'ack-refresh', 'ack-restart'].includes(scenario) ? <button type="button" onClick={() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')) }}>Resume connection</button> : null}
      {visible ? <CoachFormationBoard
        context={{ id: scopeId === 'a' ? 'club-context-a' : 'club-context-b', authorityId: scopeId === 'a' ? 'authority-a' : 'authority-b', authoritySource: 'team_staff', clubId: scenario === 'shirt-kit' ? 'club-2' : 'club-1', teamId: scopeId === 'a' ? 'team-1' : 'team-2', role: 'coach', roleRank: 30, hasActivePlanAccess: true }}
        match={scenario === 'standalone' ? null : scenario === 'race' || scenario === 'queue-switch' ? match : matches.a}
        matches={[]}
        initialBoardId={scenario === 'explicit-independent' ? 'board-a' : ''}
        startNew={['new-from-tab', 'local-formation-denied', 'names-timeout'].includes(scenario)}
        localMatchDraft={localMatchDraft}
        hasScopedRoster={localMatchDraft}
        refreshingTeam={refreshingTeam}
        onRefreshTeam={() => { setStale(false); setRefreshingTeam(false) }}
        onBack={() => { window.__formationTest.backCount = (window.__formationTest.backCount || 0) + 1; setVisible(false) }}
        palette={palette}
        players={[{ id: 'player-1', playerName: 'Player One', shirtNumber: 1 }]}
        registerBackHandler={handler => { backHandler.current = handler }}
        stale={stale}
        user={{ id: scopeId === 'a' ? 'coach-1' : 'coach-2', clubId: 'club-1', activeTeamId: scopeId === 'a' ? 'team-1' : 'team-2', role: 'coach', roleRank: scenario === 'readonly' ? 20 : 30, hasActivePlanAccess: true, isOfflineProfile: scenario === 'account-offline', ...(localMatchDraft ? { waitForCoachAuthority: async () => {
          window.__formationTest.authorityChecks = (window.__formationTest.authorityChecks || 0) + 1
          if (scenario === 'local-formation-denied') throw Object.assign(new Error('Team permission denied'), { code: '42501' })
        } } : {}) }}
      /> : null}
    </View>
  }

  createRoot(document.getElementById('root')).render(<App />)
`

const dataMock = `
  const slots = [
    { id: 'goalkeeper', group: 'goalkeeper', label: 'Goalkeeper', shortLabel: 'GK', x: 50, y: 88 },
    { id: 'defender-1', group: 'defender', label: 'Defender 1', shortLabel: 'D1', x: 25, y: 68 },
    { id: 'defender-2', group: 'defender', label: 'Defender 2', shortLabel: 'D2', x: 75, y: 68 },
    { id: 'midfielder-1', group: 'midfielder', label: 'Midfielder 1', shortLabel: 'M1', x: 25, y: 45 },
    { id: 'midfielder-2', group: 'midfielder', label: 'Midfielder 2', shortLabel: 'M2', x: 75, y: 45 },
    { id: 'forward-1', group: 'forward', label: 'Forward 1', shortLabel: 'F1', x: 50, y: 20 },
  ]
  const version = (id, number = 1, draft = {}) => ({
    id, versionNumber: number, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2',
    presetRegistryVersion: 1, placements: draft.placements || [], bench: draft.bench || [], shirtKit: draft.shirtKit || null,
  })
  const board = (id, title, linkedMatchDayId = '') => ({
    id, title, linkedMatchDayId, createdByProfileId: 'coach-1', currentVersionId: id + '-v1',
    currentVersionNumber: 1, currentVersion: version(id + '-v1'),
  })
  const raceBoards = { a: board('board-a', 'Board A', 'match-a'), b: board('board-b', 'Board B', 'match-b') }

  export const getCoachFormationPresets = async () => {
    globalThis.__formationTest.presetCalls += 1
    const presets = [{ key: '11v11-4-4-2', gameFormat: '11v11', displayName: '4-4-2', slots }]
    const state = globalThis.__formationTest
    if (['new-from-tab', 'local-formation-denied'].includes(state.mode) && !state.presetsReady) {
      return new Promise(resolve => { state.resolvePresets = () => { state.presetsReady = true; resolve(presets) } })
    }
    return presets
  }
  export const getCoachFormationPublications = async (user, boardId) => {
    const state = globalThis.__formationTest
    state.publicationCalls += 1
    if (['multiple', 'recover-audience'].includes(state.mode) && state.lastShared && state.serverBoard?.id === boardId) return [{ board_version_id: state.serverBoard.currentVersionId, match_day_id: 'match-a' }]
    return []
  }
  export const getCoachFormationResourcePublications = async () => []
  export const linkCoachFormationBoard = async (user, currentBoard, matchId) => ({ ...currentBoard, linkedMatchDayId: matchId })
  export const publishCoachFormationBoard = async () => { globalThis.__formationTest.publishCalls += 1; return {} }
  export const submitCoachMatchStartingSquad = async () => {
    const state = globalThis.__formationTest
    state.startingSquadCalls += 1
    if (state.mode === 'ack-refresh' && state.startingSquadCalls === 1) throw new Error('Network request failed')
    return {}
  }
  export const publishCoachFormationResource = async () => ({})
  export const withdrawCoachFormationBoard = async () => ({})

  export const getCoachFormationBoards = async () => {
    const state = globalThis.__formationTest
    if (state.mode === 'restored-denied' || state.mode === 'account-denied') throw Object.assign(new Error('permission denied'), { status: 403 })
    if (state.mode === 'explicit-independent' || state.mode === 'race' || state.mode === 'scope' || state.mode === 'cache' || state.mode === 'cache-missing' || state.mode === 'restored-authority' || state.mode === 'restored-revoked' || state.mode === 'loading-back') {
      const call = ++state.boardCalls
      return new Promise(resolve => { state.boardResolvers[call] = resolve })
    }
    const call = ++state.boardCalls
    if (state.mode === 'ack-refresh' && state.saveCalls > 0 && !state.refreshFailed) {
      state.refreshFailed = true
      throw new Error('Network request failed')
    }
    if (state.mode === 'ack-refresh' && state.refreshFailed) return state.serverBoard ? [state.serverBoard] : []
    if (state.mode.startsWith('fast-save') && call > 1) return new Promise(resolve => { state.boardResolvers[call] = resolve })
    if (state.mode === 'ack-restart') {
      await Promise.resolve()
      const draft = state.restartPending.draft
      return [board('old-board', 'Earlier lineup', 'match-a'), {
        ...state.restartPending.board,
        currentVersion: version('confirmed-v1', 1, draft),
      }]
    }
    if (['new-from-tab', 'local-formation-denied', 'names-timeout'].includes(state.mode)) {
      state.serverBoards ||= [board('old-a', 'Starting lineup', 'match-a'), board('old-b', 'Starting lineup (1)', 'match-a')]
      return new Promise(resolve => { state.boardResolvers[call] = () => resolve(state.serverBoards) })
    }
    if (state.mode === 'multiple') {
      if (!state.serverBoards) state.serverBoards = [board('board-a', 'Board A', 'match-a'), board('board-b', 'Board B', 'match-a'), board('board-c', 'Board C', 'match-b')]
      return state.serverBoards
    }
    return state.serverBoard ? [state.serverBoard] : []
  }

  let lastBoardList = []
  export const getCoachFormationBoardSummaries = async (user, matchId) => {
    lastBoardList = await getCoachFormationBoards(user)
    return lastBoardList.filter(item => (item.linkedMatchDayId || '') === (matchId || ''))
  }
  export const getCoachFormationBoard = async (user, id) => globalThis.__formationTest.mode === 'explicit-independent' ? raceBoards.a : lastBoardList.find(item => item.id === id) || (globalThis.__formationTest.serverBoard?.id === id ? globalThis.__formationTest.serverBoard : null)
  export const getCoachFormationRecoveryCandidates = async (user, matchId) => {
    const state = globalThis.__formationTest
    const items = state.serverBoards || (state.serverBoard ? [state.serverBoard] : lastBoardList)
    return items.filter(item => (item.linkedMatchDayId || '') === (matchId || ''))
  }

  export const saveCoachMatchFormationBoard = async (user, match, currentBoard, draft, title, shared) => {
    const state = globalThis.__formationTest
    state.saveCalls += 1
    state.lastSavedTitle = title
    if ((state.mode === 'queue-resume' || state.mode === 'queue-switch' || state.mode === 'new-board-isolation') && state.saveCalls === 1) throw new Error('Network request failed')
    if (state.mode === 'conflict') {
      const error = new Error('formation_board_version_conflict')
      error.code = 'formation_board_version_conflict'
      throw error
    }
    state.lastShared = Boolean(shared)
    state.lastMatchId = match?.id || ''
    state.serverBoard = {
      isLocked: state.mode === 'ack-refresh',
      ...(currentBoard || board('board-created-' + state.saveCalls, title || 'Created board', match?.id || '')),
      createdAt: new Date().toISOString(),
      linkedMatchDayId: match?.id || currentBoard?.linkedMatchDayId || '',
      title: title || currentBoard?.title || 'Created board',
      currentVersionId: 'board-created-v2',
      currentVersionNumber: 2,
      currentVersion: version('board-created-v2', 2, draft),
    }
    state.lastSavedBoardId = state.serverBoard.id
    if (['multiple', 'new-from-tab'].includes(state.mode)) {
      const existing = Array.isArray(state.serverBoards) ? state.serverBoards : []
      const index = existing.findIndex(item => item.id === state.serverBoard.id)
      state.serverBoards = index >= 0 ? existing.map((item, itemIndex) => itemIndex === index ? state.serverBoard : item) : [...existing, state.serverBoard]
    }
    if (state.mode === 'recover-audience' && state.saveCalls === 1) throw new Error('Network request failed')
    return state.serverBoard
  }
  export const createCoachFormationBoard = (user, match, draft, title) =>
    saveCoachMatchFormationBoard(user, match, null, draft, title, false)
  export const saveCoachFormationBoard = (user, currentBoard, draft, title) =>
    saveCoachMatchFormationBoard(user, null, currentBoard, draft, title, false)
`

const offlineMock = `
  const cachedSlots = [
    { id: 'goalkeeper', group: 'goalkeeper', label: 'Goalkeeper', shortLabel: 'GK', x: 50, y: 88 },
    { id: 'defender-1', group: 'defender', label: 'Defender 1', shortLabel: 'D1', x: 25, y: 68 },
  ]
  let stored = null
  const current = () => {
    if (stored) return stored
    if (['account-offline', 'account-denied'].includes(window.__formationTest.mode)) {
      const board = { id: 'account-board', clubId: 'club-1', teamId: 'team-1', title: 'Account saved board', linkedMatchDayId: 'match-a', gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', currentVersion: { id: 'account-version', gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', shirtKit: { type: 'away', colour: '#123456', imagePath: 'club-1/away/saved-kit.png' }, placements: [{ playerId: 'player-1', displayName: 'Player One', slotId: 'defender-1', positionGroup: 'defender', x: 0.25, y: 0.68 }], bench: [] } }
      stored = { resources: { formations: [board], formationPresets: [{ key: '11v11-4-4-2', gameFormat: '11v11', displayName: '4-4-2', slots: cachedSlots }], formationPublications: [] } }
      window.__accountSnapshot = stored
    } else if (window.__formationTest.mode === 'ack-restart') {
      const draft = { gameFormat: '11v11', presetKey: '11v11-4-4-2', placements: [{ playerId: 'player-1', displayName: 'Player One', shirtNumber: 1, slotId: 'goalkeeper', positionGroup: 'goalkeeper', x: 0.5, y: 0.88 }], bench: [] }
      const confirmed = { id: 'confirmed', title: 'New confirmed lineup', linkedMatchDayId: 'match-a', createdByProfileId: 'coach-1', isLocked: true, currentVersionId: 'confirmed-v1', currentVersionNumber: 1 }
      const pending = { acknowledged: true, board: confirmed, boardId: confirmed.id, queueKey: 'match-a:new', draft, title: confirmed.title, matchDayId: 'match-a', submitStartingSquad: true }
      window.__formationTest.restartPending = pending
      const oldBoard = { id: 'old-board', title: 'Earlier lineup', linkedMatchDayId: 'match-a' }
      stored = { resources: { formation: { board: oldBoard, boards: [oldBoard], draft: { gameFormat: '11v11', presetKey: '11v11-4-4-2', placements: [], bench: [] }, matchDayId: 'match-a', pendingSaves: { 'match-a:confirmed': pending }, localDrafts: {} } } }
    } else if (['new-from-tab', 'local-formation-denied'].includes(window.__formationTest.mode)) {
      const oldBoard = { id: 'old-a', title: 'Starting lineup', linkedMatchDayId: 'match-a' }
      const draft = { gameFormat: '11v11', presetKey: '11v11-4-4-2', placements: [{ playerId: 'old-player', displayName: 'Existing Player', slotId: 'goalkeeper', positionGroup: 'goalkeeper', x: 0.5, y: 0.88 }], bench: [] }
      stored = { resources: { formation: { board: oldBoard, draft, matchDayId: 'match-a', presets: [{ key: '11v11-4-4-2', gameFormat: '11v11', displayName: '4-4-2', slots: cachedSlots }], localDrafts: {
        'board:old-a': { board: oldBoard, draft, title: 'Existing board edit', matchDayId: 'match-a' },
      } } } }
    } else if (window.__formationTest.mode === 'new-board-isolation') {
      const otherMatchBoard = { id: 'other-match-board', title: 'Other match board', linkedMatchDayId: 'match-b', createdByProfileId: 'coach-1', currentVersionId: 'other-match-v1', currentVersionNumber: 1, currentVersion: { id: 'other-match-v1', versionNumber: 1, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: [], bench: [] } }
      stored = { resources: { formation: { board: otherMatchBoard, boards: [otherMatchBoard], draft: { gameFormat: '11v11', presetKey: '11v11-4-4-2', placements: [], bench: [] }, localDrafts: {}, matchDayId: 'match-b', pendingSave: null, pendingSaves: {}, presets: [{ key: '11v11-4-4-2', gameFormat: '11v11', displayName: '4-4-2', slots: cachedSlots }] } } }
    } else if (['cache', 'cache-missing', 'restored-authority', 'restored-revoked', 'restored-denied'].includes(window.__formationTest.mode)) {
      const draft = { gameFormat: '11v11', presetKey: '11v11-4-4-2', placements: [{ playerId: 'cached-player', displayName: 'Cached Player', shirtNumber: 9, slotId: 'goalkeeper', positionGroup: 'goalkeeper', x: 0.5, y: 0.88 }], bench: [] }
      const board = { id: 'cached-board', title: 'Cached Board', linkedMatchDayId: 'match-a', createdByProfileId: 'coach-1', currentVersionId: 'cached-v1', currentVersionNumber: 1, currentVersion: { id: 'cached-v1', versionNumber: 1, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: draft.placements, bench: [] } }
      const restored = window.__formationTest.mode.startsWith('restored-')
      if (restored) { board.canEdit = false; board.isLocked = true }
      stored = { resources: { formation: { board, boards: [board], draft, localDrafts: restored ? { 'board:cached-board': { board, draft, title: 'Draft lineup', matchDayId: 'match-a', savedAt: '2026-11-02' } } : {}, matchDayId: 'match-a', pendingSave: null, presets: [{ key: '11v11-4-4-2', gameFormat: '11v11', displayName: '4-4-2', slots: cachedSlots }] } } }
    } else stored = { resources: { formation: { pendingSave: null, localDrafts: {} } } }
    return stored
  }
  export const readCoachOfflineResources = async () => current()
  export const saveCoachOfflineResources = async (user, context, resources) => {
    if (window.__formationTest.mode === 'fast-save-no-storage') throw new Error('Device storage unavailable')
    window.__formationTest.formationWrites += 1
    const value = current()
    const previousFormation = value.resources.formation || {}
    const { clearDraftKey, ...incomingFormation } = resources.formation
    const localDrafts = { ...(previousFormation.localDrafts || {}) }
    if (clearDraftKey) delete localDrafts[clearDraftKey]
    if (incomingFormation?.pendingSaveChanges) {
      const pendingSaves = { ...(previousFormation.pendingSaves || {}) }
      Object.entries(incomingFormation.pendingSaveChanges).forEach(([pendingKey, pendingSave]) => {
        if (pendingSave === null) delete pendingSaves[pendingKey]
        else pendingSaves[pendingKey] = pendingSave
      })
      stored = { resources: { ...value.resources, ...resources, formation: { ...incomingFormation, pendingSaveChanges: undefined, pendingSaves, localDrafts, pendingSave: incomingFormation.pendingSave === undefined ? previousFormation.pendingSave : incomingFormation.pendingSave } } }
    } else {
      stored = { resources: { ...value.resources, ...resources, formation: { ...incomingFormation, pendingSaves: incomingFormation.pendingSaves === undefined ? (previousFormation.pendingSaves || {}) : incomingFormation.pendingSaves, localDrafts, pendingSave: incomingFormation.pendingSave === undefined ? previousFormation.pendingSave : incomingFormation.pendingSave } } }
    }
    window.__formationTest.lastOfflineFormation = stored.resources.formation
    return stored
  }
  export const saveCoachFormationLocalDraft = async (user, context, key, entry) => {
    if (window.__formationTest.mode === 'fast-save-no-storage') throw new Error('Device storage unavailable')
    window.__formationTest.localDraftCalls += 1
    window.__formationTest.lastLocalDraft = entry
    const value = current()
    const formation = value.resources.formation || { pendingSave: null, localDrafts: {} }
    const localDrafts = { ...(formation.localDrafts || {}) }
    if (entry) localDrafts[key] = entry
    else delete localDrafts[key]
    stored = { resources: { ...value.resources, formation: { ...formation, localDrafts } } }
    return stored
  }
`

const mocks = [
  [/coachAccountOfflineService$/, `export const resolveCoachSavedKit=async(_user,_context,versionId,imagePath)=>{
    if(window.__formationTest.mode!=='account-offline')return '';
    window.__savedKitRequest={versionId,imagePath};
    window.__savedKitUri='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jK3sAAAAASUVORK5CYII=';
    return window.__savedKitUri;
  };`],
  [/^react-native-safe-area-context$/, "import React from 'react'; import { View } from 'react-native'; export const SafeAreaProvider = ({children}) => <View style={{flex:1}}>{children}</View>; export const useSafeAreaInsets = () => ({ top: 47, right: 0, bottom: 34, left: 0 }); export const SafeAreaView = ({style,...props}) => <View {...props} style={[style,{paddingTop:47,paddingBottom:34}]} />"],
  [/coachFormationBoardData$/, dataMock],
  [/mobileKitCache$/, `const getKits = clubId => ({ home: { colour: '#ffffff', imagePath: null }, away: { colour: clubId === 'club-2' ? '#123456' : '#aabbcc', imagePath: null } }); export const peekMobileClubKits = getKits; export const loadMobileClubKits = async (clubId, publish) => { const kits = getKits(clubId); publish?.(kits); return kits }`],
  [/mobileKitImageStorage$/, `export const mobileKitImageStorage = { resolve: async uri => uri }`],
  [/^\.\/supabase$/, `export const supabase = { storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) } }`],
  [/^\.\/offline$/, offlineMock],
  [/^@expo\/vector-icons\/MaterialIcons$/, `export default () => null`],
  [/^@react-native-async-storage\/async-storage$/, `export default { getItem: async () => null, setItem: async () => {} }`],
  [/BrandLoader$/, `export const BrandLoader = () => null`],
  [/coachFriendlyErrors$/, `export const getCoachFriendlyError = error => error.message`],
]

const bundle = await build({
  stdin: { contents: entry, resolveDir: rootDir, loader: 'jsx' },
  bundle: true,
  write: false,
  jsx: 'automatic',
  loader: { '.js': 'jsx', '.png': 'dataurl' },
  alias: {
    'react-native': path.join(modules, 'react-native-web'),
    react: path.join(modules, 'react'),
    'react-dom': path.join(modules, 'react-dom'),
  },
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
  plugins: [{
    name: 'formation-async-mocks',
    setup(builder) {
      for (const [index, [filter]] of mocks.entries()) builder.onResolve({ filter }, () => ({ path: String(index), namespace: 'mock' }))
      builder.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: mocks[Number(args.path)][1], loader: 'jsx', resolveDir: rootDir }))
    },
  }],
})

const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setContent('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })

  const readPlanTitle = async () => {
    await page.getByRole('button', { name: /^(?:Formation Board options|Saved lineups \(\d+\))$/ }).click()
    const titleInput = page.getByLabel('Formation plan title', { exact: true })
    await titleInput.waitFor()
    const value = await titleInput.inputValue()
    await page.getByRole('button', { name: 'Close options', exact: true }).click()
    await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 0)
    return value
  }

  if (process.env.FORMATION_ASYNC_SCENARIO === 'names-timeout') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('button', { name: 'Save to match', exact: true }).click()
    await page.getByRole('dialog', { name: 'share options', exact: true }).getByText('Saved board names are still loading. Try saving again in a moment.', { exact: true }).waitFor({ timeout: 8000 })
    assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 0)
    await page.getByRole('button', { name: 'Close options', exact: true }).click()
    await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Native workspace back', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.backCount === 1)
    assert.equal(await page.evaluate(() => window.__formationTest.lastLocalDraft.draft.placements[0].playerId), 'player-1')
    console.log('PASS: a hung saved-name request releases Save and Back and preserves the unsaved lineup')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'new-from-tab') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    const fixtureScreen = await readFile(path.join(rootDir, 'apps/coach-mobile/src/CoachMatchDayScreen.js'), 'utf8')
    assert.match(fixtureScreen, /initialBoardId=\{formationBoardId\}\s+startNew=\{!formationBoardId\}/)
    assert.equal(await readPlanTitle(), 'Team A v Opponent A')
    await page.getByText('Editing on this phone.', { exact: false }).waitFor()
    await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByLabel('Formation plan title', { exact: true }).fill('Starting lineup')
    const saveToMatch = page.getByRole('button', { name: 'Save to match', exact: true })
    assert.equal(await saveToMatch.isEnabled(), false)
    assert.equal(await page.getByRole('radio', { name: 'Players', exact: true }).isEnabled(), false)
    await page.waitForFunction(() => window.__formationTest.lastLocalDraft?.title === 'Starting lineup')
    assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 0)
    await page.evaluate(() => window.__formationTest.resolvePresets())
    await page.getByRole('button', { name: 'Finish team refresh', exact: true }).click()
    assert.equal(await page.getByLabel('Formation plan title', { exact: true }).inputValue(), 'Starting lineup')
    await saveToMatch.click()
    await page.getByText('Checking saved board names...', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 0)
    await page.evaluate(() => window.__formationTest.boardResolvers[1]())
    await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
    const result = await page.evaluate(() => window.__formationTest.serverBoards.map(({ id, title }) => [id, title]))
    assert.deepEqual(result, [['old-a', 'Starting lineup'], ['old-b', 'Starting lineup (1)'], ['board-created-1', 'Starting lineup (2)']])
    assert.equal(await page.evaluate(() => window.__formationTest.authorityChecks), 1)
    console.log('PASS: a new pitch can be edited locally before presets and team refresh, and publishing checks current authority and saved names')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'local-formation-denied') {
    await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    await page.getByRole('button', { name: 'Native workspace back', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.backCount === 1)
    await page.getByRole('button', { name: 'Reopen new board', exact: true }).click()
    await page.getByRole('button', { name: /Player One, shirt 1/ }).first().waitFor()
    await page.evaluate(() => window.__formationTest.resolvePresets())
    await page.getByRole('button', { name: 'Finish team refresh', exact: true }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('radio', { name: 'Players', exact: true }).click()
    await page.getByRole('button', { name: 'Save to match', exact: true }).click()
    await page.evaluate(() => window.__formationTest.boardResolvers[window.__formationTest.boardCalls]())
    await page.getByRole('dialog', { name: 'share options', exact: true }).getByText('Team permission denied', { exact: true }).waitFor()
    const state = await page.evaluate(() => window.__formationTest)
    assert.equal(state.saveCalls, 0)
    assert.equal(state.publishCalls, 0)
    assert.equal(state.startingSquadCalls, 0)
    assert.equal(state.lastLocalDraft.draft.placements[0].playerId, 'player-1')
    console.log('PASS: a local draft is restored after Back and a permission denial preserves it without uploading or publishing')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'explicit-independent') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor({ timeout: 5000 })
    assert.equal(await page.evaluate(() => window.__formationTest.boardCalls), 1)
    console.log('PASS: selected board opens while the summary request is still pending')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'account-offline') {
    await page.getByText('Viewing saved Formation Boards. Connect to refresh or make changes.', { exact: true }).waitFor()
    assert.equal(await readPlanTitle(), 'Account saved board')
    assert.equal(await page.getByRole('button', { name: 'Players', exact: true }).isEnabled(), false)
    const state = await page.evaluate(() => window.__formationTest)
    assert.equal(state.boardCalls, 0)
    assert.equal(state.presetCalls, 0)
    assert.equal(state.formationWrites, 0)
    assert.equal(state.saveCalls, 0)
    await page.waitForFunction(() => Array.from(document.images).some(image => image.src === window.__savedKitUri))
    assert.deepEqual(await page.evaluate(() => window.__savedKitRequest), { versionId: 'account-version', imagePath: 'club-1/away/saved-kit.png' })
    assert.equal(await page.evaluate(() => JSON.stringify(window.__accountSnapshot).includes('data:image')), false)
    console.log('PASS: cold account-wide snapshot opens a saved Formation Board offline read-only without network or draft writes')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'account-denied') {
    await page.getByText('permission denied', { exact: true }).waitFor()
    assert.equal(await page.getByText('Viewing saved Formation Boards. Connect to refresh or make changes.', { exact: true }).count(), 0)
    console.log('PASS: live permission denial never restores an account-wide Formation Board snapshot')
  } else if ((process.env.FORMATION_ASYNC_SCENARIO || 'race') === 'race') {
    await page.getByRole('button', { name: 'Switch to match B', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.boardCalls >= 2)
    await page.evaluate(() => window.__formationTest.boardResolvers[2]([{
      id: 'board-b', title: 'Board B', linkedMatchDayId: 'match-b', createdByProfileId: 'coach-1',
      currentVersionId: 'board-b-v1', currentVersionNumber: 1,
      currentVersion: { id: 'board-b-v1', versionNumber: 1, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: [], bench: [] },
    }]))
    assert.equal(await readPlanTitle(), 'Board B')
    await page.evaluate(() => window.__formationTest.boardResolvers[1]([{
      id: 'board-a', title: 'Board A', linkedMatchDayId: 'match-a', createdByProfileId: 'coach-1',
      currentVersionId: 'board-a-v1', currentVersionNumber: 1,
      currentVersion: { id: 'board-a-v1', versionNumber: 1, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: [], bench: [] },
    }]))
    await page.waitForTimeout(80)
    assert.equal(await readPlanTitle(), 'Board B')
    console.log('PASS: stale fixture load cannot overwrite the active match board')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'scope') {
    await page.waitForFunction(() => window.__formationTest.boardCalls === 1)
    await page.getByRole('button', { name: 'Switch account and team', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.boardCalls === 2)
    assert.equal(await page.getByText('Loading Formation Board...', { exact: true }).count(), 1)
    await page.evaluate(() => window.__formationTest.boardResolvers[2]([{
      id: 'board-b', title: 'Board B', linkedMatchDayId: 'match-a', createdByProfileId: 'coach-2',
      currentVersionId: 'board-b-v1', currentVersionNumber: 1,
      currentVersion: { id: 'board-b-v1', versionNumber: 1, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: [], bench: [] },
    }]))
    assert.equal(await readPlanTitle(), 'Board B')
    await page.evaluate(() => window.__formationTest.boardResolvers[1]([{
      id: 'board-a', title: 'Board A', linkedMatchDayId: 'match-a', createdByProfileId: 'coach-1',
      currentVersionId: 'board-a-v1', currentVersionNumber: 1,
      currentVersion: { id: 'board-a-v1', versionNumber: 1, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: [], bench: [] },
    }]))
    await page.waitForTimeout(80)
    assert.equal(await readPlanTitle(), 'Board B')
    console.log('PASS: account, Team and authority changes reload without leaking the previous scope')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'cache' || process.env.FORMATION_ASYNC_SCENARIO === 'cache-missing') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    assert.equal(await readPlanTitle(), 'Cached Board')
    await page.getByText('Cached Player', { exact: true }).waitFor()
    assert.equal(await page.getByText('Loading Formation Board...', { exact: true }).count(), 0)
    await page.getByText('Refreshing Formation Board', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Formation', exact: true }).isEnabled(), false)
    await page.evaluate((missing) => window.__formationTest.boardResolvers[1](missing ? [] : [{
      id: 'cached-board', title: 'Live Board', linkedMatchDayId: 'match-a', createdByProfileId: 'coach-1',
      currentVersionId: 'cached-v2', currentVersionNumber: 2,
      currentVersion: { id: 'cached-v2', versionNumber: 2, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: [{ playerId: 'live-player', displayName: 'Live Player', shirtNumber: 8, slotId: 'goalkeeper', positionGroup: 'goalkeeper', x: 0.5, y: 0.88 }], bench: [] },
    }]), process.env.FORMATION_ASYNC_SCENARIO === 'cache-missing')
    await page.getByRole('button', { name: 'Formation', exact: true }).waitFor({ state: 'visible' })
    if (process.env.FORMATION_ASYNC_SCENARIO === 'cache-missing') {
      await page.getByText('The saved board is no longer available to this account. Cached content cannot be edited or sent.', { exact: true }).waitFor()
      assert.equal(await page.getByText('Cached Player', { exact: true }).count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Formation', exact: true }).isEnabled(), false)
      await page.getByRole('button', { name: /^(?:Formation Board options|Saved lineups \(\d+\))$/ }).click()
      await page.getByRole('button', { name: 'Start replacement board', exact: true }).click()
      assert.equal(await page.getByRole('button', { name: 'Formation', exact: true }).isEnabled(), true)
      console.log('PASS: a missing live board stays blocked until the coach starts a safe replacement')
    } else {
      await page.waitForFunction(() => document.querySelector('[aria-label="Formation"]')?.getAttribute('aria-disabled') !== 'true')
      assert.equal(await page.getByText('Refreshing Formation Board', { exact: true }).count(), 0)
      await page.getByRole('button', { name: /^(?:Formation Board options|Saved lineups \(\d+\))$/ }).click()
      assert.equal(await page.getByLabel('Formation plan title', { exact: true }).inputValue(), 'Live Board')
      await page.getByRole('button', { name: 'Close options', exact: true }).click()
      await page.getByText('Live Player', { exact: true }).waitFor()
      assert.equal(await page.getByText('Cached Player', { exact: true }).count(), 0)
      console.log('PASS: cache renders read-only, then refreshes from the matching live board')
    }
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'stable') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    await page.getByRole('button', { name: 'Equivalent parent refresh 0', exact: true }).click()
    await page.getByRole('button', { name: 'Equivalent parent refresh 1', exact: true }).waitFor()
    for (const label of ['Players', 'Formation', 'Save']) {
      await page.getByRole('button', { name: label, exact: true }).click()
      const dialogName = label === 'Save' ? 'share options' : `${label.toLowerCase()} options`
      await page.getByRole('dialog', { name: dialogName, exact: true }).waitFor()
      await page.getByRole('button', { name: 'Close options', exact: true }).click()
    }
    assert.equal(await page.getByLabel(/Player One, shirt 1/).count(), 1)
    assert.equal(await page.evaluate(() => window.__formationTest.boardCalls), 1)
    assert.equal(await page.evaluate(() => window.__formationTest.presetCalls), 1)
    console.log('PASS: equivalent parent rerenders and local actions keep edits without refetching')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'loading-back') {
    await page.waitForFunction(() => window.__formationTest.boardCalls === 1)
    await page.getByText('Loading Formation Board...', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Native workspace back', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.backCount === 1)
    assert.equal(await page.getByText('Loading Formation Board...', { exact: true }).count(), 0)
    console.log('PASS: Match Day Board can leave while its first board load is pending')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'back' || process.env.FORMATION_ASYNC_SCENARIO === 'back-offline') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    if (process.env.FORMATION_ASYNC_SCENARIO === 'back-offline') {
      await page.getByRole('button', { name: 'Lose connection', exact: true }).click()
      assert.equal(await page.getByText('Offline draft', { exact: true }).count(), 0, 'Offline storage does not cover the pitch with a persistent banner')
    }
    await page.getByRole('button', { name: 'Native workspace back', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.backCount === 1)
    assert.equal(await page.evaluate(() => window.__formationTest.lastLocalDraft?.draft?.placements?.[0]?.playerId), 'player-1')
    assert.ok(await page.evaluate(() => window.__formationTest.localDraftCalls >= 1))
    console.log(`PASS: native workspace Back protects a rapid lineup edit before closing (${process.env.FORMATION_ASYNC_SCENARIO})`)
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'panels') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    const repeats = process.env.FORMATION_STRESS === '1' ? 20 : 2
    const observations = []
    for (let repeat = 0; repeat < repeats; repeat += 1) {
      const started = performance.now()
      for (const label of ['Players', 'Formation', 'Save']) {
        await page.getByRole('button', { name: label, exact: true }).click()
        const dialogName = label === 'Save' ? 'share options' : `${label.toLowerCase()} options`
        await page.getByRole('dialog', { name: dialogName, exact: true }).waitFor()
        await page.getByRole('button', { name: 'Close options', exact: true }).click()
        await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 0)
      }
      await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
      await page.getByRole('dialog', { name: 'Choose Player', exact: true }).waitFor()
      await page.getByRole('button', { name: 'Close Player picker', exact: true }).click()
      await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 0)
      observations.push(Math.round(performance.now() - started))
    }
    if (repeats > 2) console.log('Formation panel cycle timings in ms:', observations.join(', '))
    assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 0)
    console.log('PASS: Players, Formation, Save and empty positions repeatedly open and close without writes')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'restored-denied') {
    await page.getByText('Board unavailable', { exact: true }).waitFor()
    assert.equal(await readPlanTitle(), 'Draft lineup')
    assert.equal(await page.getByRole('button', { name: 'Formation', exact: true }).isEnabled(), false)
    assert.equal(await page.getByRole('button', { name: 'Try again', exact: true }).count(), 1)
    console.log('PASS: denied refresh keeps a restored board blocked and offers a retry')
  } else if (['restored-authority', 'restored-revoked'].includes(process.env.FORMATION_ASYNC_SCENARIO)) {
    await page.getByText('Refreshing Formation Board', { exact: true }).waitFor()
    await page.evaluate((revoked) => window.__formationTest.boardResolvers[1](revoked ? [] : [{
      id: 'cached-board', title: 'Live Board', linkedMatchDayId: 'match-a', createdByProfileId: 'coach-1',
      isLocked: false, canEdit: true, currentVersionId: 'cached-v2', currentVersionNumber: 2,
      currentVersion: { id: 'cached-v2', versionNumber: 2, gameFormat: '11v11', formationPresetKey: '11v11-4-4-2', placements: [], bench: [] },
    }]), process.env.FORMATION_ASYNC_SCENARIO === 'restored-revoked')
    if (process.env.FORMATION_ASYNC_SCENARIO === 'restored-revoked') {
      await page.getByText('Board unavailable', { exact: true }).waitFor()
      assert.equal(await page.getByRole('button', { name: 'Formation', exact: true }).isEnabled(), false)
    } else {
      await page.waitForFunction(() => document.querySelector('[aria-label="Formation"]')?.getAttribute('aria-disabled') !== 'true')
      await page.getByText('Cached Player', { exact: true }).waitFor()
      await page.getByRole('button', { name: /^(?:Formation Board options|Saved lineups \(\d+\))$/ }).click()
      assert.equal(await page.getByLabel('Formation plan title', { exact: true }).inputValue(), 'Draft lineup')
    }
    console.log('PASS: restored draft respects current board authority and remains protected')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'ack-restart') {
    await page.getByLabel('Player One, shirt 1', { exact: true }).waitFor()
    await page.waitForFunction(() => window.__formationTest.lastOfflineFormation?.pendingSaves?.['match-a:confirmed']?.acknowledged)
    await page.getByRole('button', { name: 'Resume connection', exact: true }).click()
    await page.getByText('New confirmed lineup saved to this match. Starting squad submitted. Coaches only.', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 0)
    assert.equal(await page.evaluate(() => window.__formationTest.startingSquadCalls), 1)
    assert.deepEqual(await page.evaluate(() => window.__formationTest.lastOfflineFormation.pendingSaves), {})
    console.log('PASS: restart locates the acknowledged new lineup behind an older cached board and submits its starting squad once')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'readonly') {
    await page.getByText('Viewing only', { exact: true }).waitFor()
    assert.equal(await page.getByRole('img', { name: 'Add Player at Goalkeeper', exact: true }).count(), 1)
    assert.equal(await page.getByRole('button', { name: 'Players', exact: true }).isEnabled(), false)
    assert.equal(await page.getByRole('button', { name: 'Formation', exact: true }).isEnabled(), false)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Save to match', exact: true }).isEnabled(), false)
    assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 0)
    console.log('PASS: read-only staff can view the board but cannot edit or save')
  } else if (process.env.FORMATION_ASYNC_SCENARIO === 'multiple') {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    await page.getByRole('button', { name: /^(?:Formation Board options|Saved lineups \(\d+\))$/ }).click()
    await page.getByText('Hide saved boards', { exact: true }).waitFor()
    await page.getByText('Board A', { exact: true }).waitFor()
    await page.getByText('Board B', { exact: true }).waitFor()
    assert.equal(await page.getByText('Board C', { exact: true }).count(), 0)
    await page.getByText('Board B', { exact: true }).click()
    await page.getByRole('button', { name: /^(?:Formation Board options|Saved lineups \(\d+\))$/ }).click()
    assert.equal(await page.getByLabel('Formation plan title', { exact: true }).inputValue(), 'Board B')
    await page.getByRole('button', { name: 'Close options', exact: true }).click()
    await page.getByRole('dialog', { name: 'formation options', exact: true }).waitFor({ state: 'hidden' })
    await page.waitForTimeout(1000)
    await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
    await page.getByRole('dialog', { name: 'Choose Player', exact: true }).waitFor()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByLabel('Formation plan title', { exact: true }).fill('Board B revised')
    await page.getByRole('radio', { name: 'Players', exact: true }).click()
    await page.getByRole('button', { name: 'Save to match', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.saveCalls > 0)
    assert.equal(await page.evaluate(() => window.__formationTest.serverBoards.find(item => item.id === 'board-b')?.title), 'Board B revised')
    assert.equal(await page.evaluate(() => window.__formationTest.lastShared), true)
    await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: /^(?:Formation Board options|Saved lineups \(\d+\))$/ }).click()
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'New board', exact: true }).click()
    await page.getByRole('dialog', { name: 'details options', exact: true }).waitFor({ state: 'hidden' })
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    await page.waitForTimeout(1000)
    await page.getByRole('button', { name: 'Add Player at Goalkeeper', exact: true }).click()
    await page.getByRole('dialog', { name: 'Choose Player', exact: true }).waitFor()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('button', { name: 'Save to match', exact: true }).click()
    await page.waitForFunction(() => window.__formationTest.serverBoards.some(item => item.title === 'Lineup 3'))
    await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
    assert.notEqual(await page.evaluate(() => window.__formationTest.lastSavedBoardId), 'board-a')
    assert.notEqual(await page.evaluate(() => window.__formationTest.lastSavedBoardId), 'board-b')
    console.log('PASS: same-match saved boards stay isolated, other-match boards remain hidden, and New board appends safely')
  } else {
    await page.getByLabel('Formation pitch', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Confirm formation', exact: true }).count(), 0)
    await page.getByRole('button', { name: process.env.FORMATION_ASYNC_SCENARIO === 'shirt-kit' ? 'Add Player at Defender' : 'Add Player at Goalkeeper', exact: true }).first().click()
    await page.getByRole('button', { name: /#1 Player One.*Add/ }).click()
    if (process.env.FORMATION_ASYNC_SCENARIO === 'shirt-kit') {
      const marker = page.getByLabel('Player One, shirt 1', { exact: true })
      await marker.waitFor()
      assert.equal(await marker.locator('feFlood').getAttribute('flood-color'), '#ffffff')
      await page.getByRole('button', { name: 'Away', exact: true }).click()
      assert.equal(await marker.locator('feFlood').getAttribute('flood-color'), '#123456')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
      assert.equal(await page.evaluate(() => window.__formationTest.serverBoard.currentVersion.shirtKit.type), 'away')
      assert.equal(await page.getByRole('button', { name: 'Away', exact: true }).evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(220, 252, 231)')
      assert.equal(await marker.locator('feFlood').getAttribute('flood-color'), '#123456')
      console.log('PASS: Away shirt comes from the active club and is retained on the saved lineup')
    } else await page.getByRole('button', { name: 'Save', exact: true }).click()
    if (process.env.FORMATION_ASYNC_SCENARIO === 'queue-resume') {
      await page.getByLabel('Formation plan title', { exact: true }).fill('Queued lineup')
      await page.getByRole('radio', { name: 'Players', exact: true }).click()
    }
    if (process.env.FORMATION_ASYNC_SCENARIO === 'conflict') {
      await page.getByLabel('Formation plan title', { exact: true }).fill('Conflicted lineup')
    }
    if (process.env.FORMATION_ASYNC_SCENARIO === 'queue-resume' || process.env.FORMATION_ASYNC_SCENARIO === 'conflict') {
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      if (process.env.FORMATION_ASYNC_SCENARIO === 'queue-resume') {
        await page.getByText('Saved on this phone. Saving to the match has not been confirmed. Keep this board open to retry automatically, or tap Save to match to retry now.', { exact: true }).waitFor()
        assert.equal(await page.evaluate(() => Object.keys(window.__formationTest.lastOfflineFormation?.pendingSaves || {}).length), 1, 'Network failure stores the pending save in the keyed map')
        await page.getByRole('button', { name: 'Close options', exact: true }).click()
        await page.getByRole('button', { name: 'Save', exact: true }).click()
        await page.getByLabel('Formation plan title', { exact: true }).fill('Later unsaved title')
        await page.getByRole('radio', { name: 'Coaches only', exact: true }).click()
        await page.getByRole('button', { name: 'Close options', exact: true }).click()
        await page.getByRole('button', { name: 'Resume connection', exact: true }).dblclick()
        await page.waitForFunction(() => window.__formationTest.saveCalls === 2)
        await page.waitForTimeout(120)
        assert.equal(await page.evaluate(() => window.__formationTest.lastSavedTitle), 'Queued lineup')
        assert.equal(await page.evaluate(() => window.__formationTest.lastShared), true)
        assert.equal(await page.evaluate(() => window.__formationTest.publishCalls), 0, 'Queued save must not publish automatically')
        assert.equal(await page.evaluate(() => Object.keys(window.__formationTest.lastOfflineFormation?.pendingSaves || {}).length), 0, 'Successful retry clears the queued save')
        await page.getByRole('button', { name: 'Save', exact: true }).click()
        assert.equal(await page.getByLabel('Formation plan title', { exact: true }).inputValue(), 'Later unsaved title')
        await page.getByRole('button', { name: 'Save to match', exact: true }).click()
        await page.waitForFunction(() => window.__formationTest.saveCalls === 3)
        assert.equal(await page.evaluate(() => window.__formationTest.lastShared), false, 'Later audience edit remains coaches-only when saved manually')
        await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
        console.log('PASS: failed save queues a snapshot, resumes once without publishing, and preserves later edits')
      } else {
        await page.getByText(/newer version/).first().waitFor()
        assert.equal(await page.getByRole('button', { name: 'Reload latest version', exact: true }).count(), 1)
        assert.equal(await page.getByRole('button', { name: 'Retry save', exact: true }).count(), 0, 'Version conflicts must not retry the save')
        assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 1)
        console.log('PASS: version conflict stays actionable without retrying the save')
      }
      assert.deepEqual(errors, [])
    } else if (process.env.FORMATION_ASYNC_SCENARIO === 'recover-audience') {
      await page.getByRole('radio', { name: 'Players', exact: true }).click()
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByText(/^Saved on this phone\. Saving to the match has not been confirmed\./).waitFor()
      await page.getByRole('radio', { name: 'Coaches only', exact: true }).click()
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await page.getByText(/Visible to players\. Save again to apply your new sharing choice\./).waitFor()
      assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 1)
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
      const { lastSavedBoardId, lastShared, saveCalls } = await page.evaluate(() => window.__formationTest)
      assert.equal(saveCalls, 2)
      assert.equal(lastSavedBoardId, 'board-created-1')
      assert.equal(lastShared, false)
      console.log('PASS: recovery reports the confirmed audience and keeps a later sharing choice for the existing board')
    } else if (process.env.FORMATION_ASYNC_SCENARIO === 'ack-refresh') {
      await page.getByRole('switch', { name: 'Submit as starting squad', exact: true }).click()
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByText(/^Saved to this match\. Refreshing the saved lineup is pending\./).waitFor()
      await page.getByRole('button', { name: 'Close options', exact: true }).click()
      await page.getByRole('button', { name: 'Resume connection', exact: true }).click()
      await page.waitForFunction(() => window.__formationTest.refreshFailed)
      assert.equal(await page.getByText(/^Saved on this phone\./).count(), 0, 'A confirmed server save must never be described as phone-only')
      await page.getByRole('button', { name: 'Resume connection', exact: true }).dblclick()
      await page.waitForFunction(() => Object.keys(window.__formationTest.lastOfflineFormation?.pendingSaves || {}).length === 0)
      assert.equal(await page.evaluate(() => window.__formationTest.saveCalls), 1, 'Refresh failure after acknowledgement must not issue a second RPC')
      assert.equal(await page.evaluate(() => window.__formationTest.startingSquadCalls), 2, 'Only the interrupted squad submission is retried')
      console.log('PASS: acknowledged save resumes the interrupted squad submission and reconciles a failed refresh without duplicating the save')
    } else if (process.env.FORMATION_ASYNC_SCENARIO === 'queue-switch') {
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByText('Saved on this phone. Saving to the match has not been confirmed. Keep this board open to retry automatically, or tap Save to match to retry now.', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => Object.keys(window.__formationTest.lastOfflineFormation?.pendingSaves || {}).length), 1)
      await page.getByRole('button', { name: 'Close options', exact: true }).click()
      await page.getByRole('button', { name: 'Switch to match B', exact: true }).click()
      await page.getByLabel('Formation pitch', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Switch to match A', exact: true }).click()
      await page.getByLabel('Formation pitch', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await page.getByText('Saved on this phone. Saving to the match has not been confirmed. Keep this board open to retry automatically, or tap Save to match to retry now.', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => Object.keys(window.__formationTest.lastOfflineFormation?.pendingSaves || {}).filter(key => key.startsWith('match-a:')).length), 1, 'Queued intent survives another match route')
      console.log('PASS: queued intent survives navigating to another match and returning')
    } else if (process.env.FORMATION_ASYNC_SCENARIO === 'new-board-isolation') {
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByText('Saved on this phone. Saving to the match has not been confirmed. Keep this board open to retry automatically, or tap Save to match to retry now.', { exact: true }).waitFor()
      const formation = await page.evaluate(() => window.__formationTest.lastOfflineFormation)
      assert.notEqual(formation?.board?.linkedMatchDayId, 'match-b', 'New-board failure must not leak another match board')
      assert.equal(formation?.pendingSave?.matchDayId, 'match-a')
      assert.equal(Object.keys(formation?.pendingSaves || {}).some(key => key.startsWith('match-a:')), true)
      console.log('PASS: new-board failure keeps offline identity scoped to the active match')
    }
    if (process.env.FORMATION_ASYNC_SCENARIO === 'standalone') {
      await page.getByLabel('Formation plan title', { exact: true }).fill('Standalone practice plan')
      assert.equal(await page.getByRole('switch', { name: 'Submit as starting squad' }).count(), 0)
      await page.getByRole('button', { name: 'Save board', exact: true }).click()
      await page.getByText('Standalone practice plan saved to Saved formation boards.', { exact: true }).waitFor()
      const state = await page.evaluate(() => window.__formationTest)
      assert.equal(state.saveCalls, 1)
      assert.equal(state.lastMatchId, '')
      assert.equal(state.startingSquadCalls, 0)
      await page.getByRole('button', { name: 'Saved lineups (1)', exact: true }).click()
      await page.getByText('Standalone practice plan', { exact: true }).waitFor()
      console.log('PASS: standalone board saves and reopens without a fixture or starting squad')
    }
    if (process.env.FORMATION_ASYNC_SCENARIO.startsWith('fast-save')) {
      const shared = process.env.FORMATION_ASYNC_SCENARIO === 'fast-save'
      await page.getByLabel('Formation plan title', { exact: true }).fill('Starting lineup')
      if (shared) await page.getByRole('radio', { name: 'Players', exact: true }).click()
      const writesBeforeSave = await page.evaluate(() => window.__formationTest.formationWrites)
      await page.getByRole('button', { name: 'Save to match', exact: true }).click()
      await page.getByRole('dialog', { name: 'share options', exact: true }).waitFor({ state: 'hidden' })
      const savedLineups = page.getByRole('button', { name: 'Saved lineups (1)', exact: true })
      await savedLineups.click({ timeout: 3000 })
      const status = shared ? 'Visible to players' : 'Saved to match | Coaches only'
      await page.getByText(`${status} | 1 on pitch | 0 Subs`, { exact: true }).waitFor()
      const calls = await page.evaluate(() => {
        const { boardCalls, publicationCalls, saveCalls, startingSquadCalls, lastShared } = window.__formationTest
        return { boardCalls, publicationCalls, saveCalls, startingSquadCalls, lastShared }
      })
      assert.deepEqual(calls, { boardCalls: 1, publicationCalls: 0, saveCalls: 1, startingSquadCalls: 0, lastShared: shared })
      if (shared) {
        const { formationWrites, lastOfflineFormation } = await page.evaluate(() => window.__formationTest)
        assert.equal(formationWrites - writesBeforeSave, 2, 'Only the pending save and the completed save need cache writes')
        assert.deepEqual(lastOfflineFormation.pendingSaves, {})
        assert.deepEqual(lastOfflineFormation.localDrafts, {})
        assert.equal(lastOfflineFormation.matchPublications[0].board_version_id, lastOfflineFormation.board.currentVersionId)
      }
      await page.getByText('Starting lineup', { exact: true }).waitFor()
      console.log(`PASS: confirmed save updates the editor and saved lineups without a team-list or publication reload (${process.env.FORMATION_ASYNC_SCENARIO})`)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
