// One game of the marketplace at a time: another game, played here by a stand-in, takes the band and
// gives it back.
import { expect, mock, test } from 'claude-code/testing'
import type { Engine, Plugin } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAND = {
  plugin: 'mah-jong',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const
const START = { cwd: '/repo', surface: 'terminal', isInteractive: true } as const
// a key of the band while this game draws it
const KEY = 'hand'

// another game, called up by /other at the time given
const OTHER: Plugin = {
  name: 'hold-em',
  register(on) {
    on('command.run', { command: 'other' }, async ($, e) => {
      await $.state.set({ plugin: 'hold-em', key: 'seat' }, Number(e.args))
      return { text: '' }
    })
  },
}

function boot(on: On, seat?: number) {
  const clock = mock.clock(on, { now: 1000 })
  mock.store(on, seat === undefined ? {} : { seat })
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine band</Text>
  })
  return clock
}

const run = ($: Engine, command: string, args = '') =>
  $.command.run({ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as never)

test('another game called up takes the band; this one is back when its command is run', { plugins: [OTHER] }, async ($, on) => {
  boot(on)
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ key: KEY })).toBeDefined()
  await run($, 'other', '5000')
  expect(await ui.find({ key: KEY })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'engine band' })).toBeDefined()
  await run($, 'mj')
  expect(await ui.find({ key: KEY })).toBeDefined()
  await ui.unmount()
})

test('the next session opens with the game played last', { plugins: [OTHER] }, async ($, on) => {
  boot(on, 300)
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)
  await run($, 'other', '299')
  expect(await ui.find({ key: KEY })).toBeDefined()
  await run($, 'other', '301')
  expect(await ui.find({ key: KEY })).toBeUndefined()
  await ui.unmount()
})

test('/mj hides the table it shows, and calls up the one it does not', { plugins: [OTHER] }, async ($, on) => {
  boot(on)
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)
  await run($, 'mj')
  expect(await ui.find({ key: KEY })).toBeUndefined()
  // hidden, then another game played: /mj brings the table back, not hides it twice
  await run($, 'other', '5000')
  await run($, 'mj')
  expect(await ui.find({ key: KEY })).toBeDefined()
  await ui.unmount()
})
