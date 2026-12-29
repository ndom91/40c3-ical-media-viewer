/** Switching, importing, sharing and saving lists. */
import { app, current, known, mine, save } from './app.ts'
import { normalise, parseHash, shareHash, type SharedList } from './codec.ts'
import { $, esc, plural, toast } from './dom.ts'
import { parseIcs } from './ics.ts'
import { DEFAULT_NAME, addList, find, removeList, sameTalks, uniqueName } from './store.ts'

const MAX_FILE = 10 * 1024 * 1024
const sheet = $<HTMLDialogElement>('sheet')
const file = $<HTMLInputElement>('file')
let changed: () => void
let renaming = false
/** List the next chosen file replaces; empty means a new list. */
let target = ''

const seenIn = (ids: number[]) => known(ids).filter((t) => app.state.seen[t.id]).length

function commit() {
  save()
  changed()
}

function clearHash() {
  history.replaceState(null, '', location.pathname + location.search)
}

export function closePreview() {
  app.preview = null
  if (location.hash) clearHash()
}

// ---- Import ----

export function pickFile(listId = '') {
  target = listId
  file.value = ''
  file.click()
}

async function importFile(source: File, listId = '') {
  if (!app.byId.size) return toast('Still loading the talks. Try again in a moment.')
  if (source.size > MAX_FILE) return toast('That file is too big to be a favorites calendar.')
  const result = parseIcs(await source.text(), app.data.talks)
  if (!result) return toast('That isn’t a calendar file. Look for one ending in .ics.')
  if (!result.talks.length) return toast('No 40C3 talks in there. Is it your favorites export from the hub?')
  const skipped = result.unknown ? `, ${result.unknown} won’t be recorded` : ''
  closePreview()
  // The same calendar again, say after starring more talks, updates your list.
  const own = mine()
  const existing = find(app.state, listId) ?? (own?.name === result.name ? own : undefined)
  if (existing) {
    const before = existing.talks
    const added = result.talks.filter((id) => !before.includes(id)).length
    const removed = before.filter((id) => !result.talks.includes(id)).length
    existing.talks = result.talks
    app.state.active = existing.id
    if (added || removed)
      toast(`${added} added, ${removed} removed${skipped}`, 'Undo', () => {
        existing.talks = before
        commit()
      })
    else toast(`“${existing.name}” is already up to date`)
  } else {
    addList(app.state, result.name || DEFAULT_NAME, result.talks, true)
    toast(`${plural(result.talks.length, 'talk')} added${skipped}`, 'Share list', () => void share(), 8000)
  }
  app.state.tab = 'ready'
  app.state.topic = ''
  commit()
}

// ---- Share ----

async function share() {
  const list = current()
  if (!list) return
  const url = `${location.origin}${location.pathname}${shareHash({ name: list.name === DEFAULT_NAME ? '' : list.name, talks: list.talks })}`
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      return await navigator.share({ title: `40C3: ${list.name || 'Watchlist'}`, url })
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    toast('Link copied')
  } catch {
    // Clipboard refused: leave the link in the address bar instead.
    location.hash = new URL(url).hash
    toast('Copy the link from the address bar')
  }
}

/** Reads a shared list from the address. Returns true if there was one. */
export function openHash(): boolean {
  const shared = parseHash(location.hash)
  if (!shared) return false
  if (shared === 'invalid' || !known(shared.talks).length) {
    clearHash()
    toast('That link doesn’t work. Part of it may be missing, so ask for it again.')
    return false
  }
  const saved = app.state.lists.find((l) => sameTalks(l.talks, normalise(shared.talks)))
  if (saved) {
    const switched = app.state.active !== saved.id || app.preview
    app.state.active = saved.id
    closePreview()
    if (switched) toast(`You already have this list as “${saved.name}”`)
  } else {
    app.preview = shared
    app.state.tab = 'ready'
    app.state.topic = ''
  }
  save()
  return true
}

const label = (list: SharedList) => list.name || 'Shared list'
/** A friend's list saved earlier under the same name. */
const olderCopy = (list: SharedList) => app.state.lists.find((l) => l.name === label(list) && l.id !== app.state.mine)

export function renderPreview() {
  const box = $('preview')
  const list = app.preview
  box.hidden = !list
  if (!list) return
  const own = mine()
  const both = own ? list.talks.filter((id) => own.talks.includes(id)).length : 0
  const older = olderCopy(list)
  box.innerHTML = `<p><b>${esc(label(list))}</b>Someone shared ${plural(known(list.talks).length, 'talk')} with you.${both ? ` ${both} ${both === 1 ? 'is' : 'are'} on your list too.` : ''}</p>
<div class="act">${older ? '<button class="btn go t-press" data-act="update">Update my copy</button>' : ''}<button class="btn ${older ? '' : 'go '}t-press" data-act="save">${older ? 'Save as new' : 'Save list'}</button><button class="more t-press" data-act="dismiss">${app.state.lists.length ? 'Back to my lists' : 'Not now'}</button></div>`
}

$('preview').onclick = (e) => {
  const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act
  const list = app.preview
  if (!act || !list) return
  if (act === 'save') toast(`Saved as “${addList(app.state, label(list), list.talks, false).name}”`)
  if (act === 'update') {
    const older = olderCopy(list)
    if (older) {
      older.talks = normalise(list.talks)
      app.state.active = older.id
      toast(`Updated “${older.name}”`)
    }
  }
  closePreview()
  commit()
}

// ---- Switcher ----

function renderSheet() {
  const s = app.state
  const rows = s.lists.map((l) => {
    const active = !app.preview && l.id === s.active
    const total = known(l.talks).length
    const name =
      active && renaming
        ? `<form class="rename"><input name="name" value="${esc(l.name)}" maxlength="60" aria-label="List name" autocomplete="off" enterkeyhint="done" /><button class="btn go t-press">Save</button></form>`
        : `<button class="pick t-press" data-pick="${esc(l.id)}"${active ? ' aria-current="true"' : ''}><i aria-hidden="true"></i><span><b>${esc(l.name)}</b><small>${l.id === s.mine ? 'Yours · ' : ''}${plural(total, 'talk')}, ${seenIn(l.talks)} watched</small></span></button>`
    const actions =
      active && !renaming
        ? `<div class="ops"><button class="link" data-act="rename">Rename</button><button class="link" data-act="replace">Update from .ics</button>${l.id === s.mine ? '' : '<button class="link" data-act="mine">This one’s mine</button>'}<button class="link" data-act="delete">Delete</button></div>`
        : ''
    return `<li>${name}${actions}</li>`
  })
  sheet.firstElementChild!.innerHTML = `<div class="sheet-head"><h2 id="sheet-title">Your lists</h2><button class="more t-press" data-act="close">Close</button></div>
<ul>${rows.join('')}</ul>
<button class="btn t-press wide" data-act="add">Add a list from .ics</button>
<p>Want a friend’s list here? Open the link they sent you.</p>`
}

function openSheet() {
  renaming = false
  renderSheet()
  sheet.showModal()
}

sheet.onclick = (e) => {
  const el = e.target as Element
  if (el === sheet) return sheet.close()
  const pick = el.closest<HTMLElement>('[data-pick]')?.dataset.pick
  const act = el.closest<HTMLElement>('[data-act]')?.dataset.act
  const s = app.state
  const active = find(s, s.active)
  if (pick) {
    closePreview()
    if (s.active !== pick) s.topic = ''
    s.active = pick
    sheet.close()
    return commit()
  }
  if (act === 'close') sheet.close()
  if (act === 'add' || act === 'replace') {
    sheet.close()
    pickFile(act === 'replace' ? active?.id : '')
  }
  if (act === 'rename') {
    renaming = true
    renderSheet()
    sheet.querySelector('input')?.select()
  }
  if (act === 'mine' && active) {
    s.mine = active.id
    renderSheet()
    commit()
  }
  if (act === 'delete' && active) {
    const undo = removeList(s, active.id)
    sheet.close()
    toast(`Deleted “${active.name}”`, 'Undo', () => {
      undo()
      commit()
    })
    commit()
  }
}

sheet.addEventListener('submit', (e) => {
  e.preventDefault()
  const active = find(app.state, app.state.active)
  const name = String(new FormData(e.target as HTMLFormElement).get('name') ?? '')
  if (active) active.name = uniqueName(app.state, name || active.name, active.id)
  renaming = false
  renderSheet()
  commit()
})

export function setupLists(onChange: () => void) {
  changed = onChange
  file.onchange = () => file.files?.[0] && importFile(file.files[0], target)
  $('switch').onclick = openSheet
  $('share').onclick = share

  // Drop a calendar anywhere on the page.
  let depth = 0
  const drag = (on: boolean) => document.body.classList.toggle('drop', on)
  const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
  addEventListener('dragenter', (e) => files(e) && (depth++, drag(true)))
  addEventListener('dragleave', (e) => files(e) && --depth <= 0 && ((depth = 0), drag(false)))
  addEventListener('dragover', (e) => files(e) && e.preventDefault())
  addEventListener('drop', (e) => {
    if (!files(e)) return
    e.preventDefault()
    depth = 0
    drag(false)
    const dropped = e.dataTransfer?.files[0]
    if (dropped) importFile(dropped)
  })
}
