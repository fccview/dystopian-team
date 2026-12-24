const hireView = document.querySelector('#hire')
const leaveView = document.querySelector('#leave')
const MODELS = ['opus', 'sonnet', 'haiku', 'fable']

const teamsNow = () => JSON.parse(hireView.dataset.teams)
const fieldOf = (root, name) => root.querySelector(`[data-field=${name}]`)

const options = (select, list, wanted = select.value) => {
  const drawn = JSON.stringify(list)

  if (select.dataset.drawn !== drawn) {
    select.dataset.drawn = drawn
    select.replaceChildren(
      ...list.map(([value, label]) => {
        const one = make('option', '', label)
        one.value = value
        return one
      }),
    )
  }

  select.value = list.some(([value]) => value === wanted) ? wanted : (list[0]?.[0] ?? '')
}

const jobIn = root => {
  const field = name => fieldOf(root, name)
  const quirks = root.querySelector('.quirks')

  const toggle = () => {
    quirks.hidden = field('auto').checked
  }

  field('auto').addEventListener('change', () => {
    toggle()
    if (!quirks.hidden) field('name').focus()
  })
  return {
    field,
    draw: (team, job = {}, skip) => {
      const bosses = [
        ...new Set([
          ...(team?.members || []).map(one => one.name),
          ...(team?.members || []).map(one => one.reportsTo).filter(Boolean),
        ]),
      ].filter(one => one !== skip)

      const models = [...new Set([...MODELS, ...(team?.members || []).map(one => one.model)])]

      options(
        field('model'),
        models.map(one => [one, one[0].toUpperCase() + one.slice(1)]),
        job.model,
      )
      options(
        field('reportsTo'),
        [['', 'Not set'], ...bosses.map(one => [one, one])],
        job.reportsTo,
      )
      for (const name of ['role', 'speciality', 'level', 'effort'])
        if (name in job) field(name).value = job[name] || ''
    },
    read: () => {
      const names = [
        'role',
        'speciality',
        'model',
        'effort',
        'level',
        'reportsTo',
        ...(field('auto').checked ? [] : ['name', 'gender', 'character']),
      ]

      const job = Object.fromEntries(
        names.map(name => [name, field(name).value.trim()]).filter(([, value]) => value),
      )

      if (!job.role) throw new Error('Give the job a title.')
      if (!field('auto').checked && !job.name)
        throw new Error('Give them a name, or let the coordinator choose.')
      return job
    },
    clear: () => {
      for (const name of [
        'role',
        'speciality',
        'level',
        'effort',
        'reportsTo',
        'name',
        'character',
      ])
        field(name).value = ''
      field('gender').value = 'neutral'
      field('auto').checked = true
      toggle()
    },
  }
}

const hireJob = jobIn(hireView)
const leaveJob = jobIn(leaveView)
const newJob = leaveView.querySelector('.new-job')
const leaveButton = leaveView.querySelector('.send button')

const whoNow = () => {
  const [team, name] = JSON.parse(fieldOf(leaveView, 'who').value || '["",""]')
  const found = teamsNow().find(one => one.name === team)

  return { team: found, one: found?.members.find(one => one.name === name) }
}

const drawLeave = isNew => {
  const { team, one } = whoNow()
  const isFiring = fieldOf(leaveView, 'how').value === 'fired'

  newJob.hidden = !fieldOf(leaveView, 'replace').value
  leaveJob.draw(
    team,
    isNew && one
      ? {
          role: one.role,
          speciality: one.speciality,
          level: one.level,
          effort: one.effort,
          model: one.model,
          reportsTo: one.reportsTo || '',
        }
      : {},
    one?.name,
  )
  leaveButton.textContent = (isFiring ? 'Fire' : 'Retire') + (one ? ` ${one.name}` : '')
}

const drawStaff = () => {
  const teams = teamsNow()
  const pick = fieldOf(hireView, 'team')

  options(
    pick,
    teams.map(one => [one.name, one.name]),
  )
  hireView.querySelector('.which').hidden = teams.length < 2
  hireJob.draw(teams.find(one => one.name === pick.value))

  const who = fieldOf(leaveView, 'who')
  const was = who.value

  options(
    who,
    teams.flatMap(team =>
      team.members
        .filter(one => !one.isFixed)
        .map(one => [JSON.stringify([team.name, one.name]), `${one.name}, ${one.role}`]),
    ),
  )
  drawLeave(who.value !== was)
}

fieldOf(hireView, 'team').addEventListener('change', drawStaff)
fieldOf(leaveView, 'who').addEventListener('change', () => drawLeave(true))
for (const name of ['how', 'replace'])
  fieldOf(leaveView, name).addEventListener('change', () => drawLeave(false))

const staffButton = (root, submit) => {
  const button = root.querySelector('.send button')
  const state = root.querySelector('.state')

  const tell = (text, isError) => {
    state.textContent = text
    state.classList.toggle('failed', !!isError)
  }

  root.addEventListener('input', () => {
    if (!button.disabled) tell('')
  })
  button.addEventListener('click', async () => {
    button.disabled = true
    tell('Saving...')

    try {
      const said = await submit()
      tell('')
      await refresh().catch(() => {})
      popup(said)
      location.hash = '#teams'
    } catch (error) {
      tell(error.message, true)
    } finally {
      button.disabled = false
    }
  })
}

staffButton(hireView, async () => {
  const person = hireJob.read()
  const said = await post({ staff: { act: 'hire', team: fieldOf(hireView, 'team').value, person } })

  hireJob.clear()
  return said
})
staffButton(leaveView, async () => {
  const { team, one } = whoNow()
  if (!one) throw new Error('Choose who.')

  const replacement = fieldOf(leaveView, 'replace').value ? leaveJob.read() : undefined

  const said = await post({
    staff: {
      act: 'leave',
      team: team.name,
      name: one.name,
      how: fieldOf(leaveView, 'how').value,
      reason: fieldOf(leaveView, 'reason').value.trim(),
      replacement,
    },
  })

  fieldOf(leaveView, 'reason').value = fieldOf(leaveView, 'replace').value = ''
  leaveJob.clear()
  return said
})
document.addEventListener('click', async event => {
  const link = event.target.closest('.staff')
  if (!link) return
  const { team, name, opening } = link.dataset

  if (link.classList.contains('hire')) {
    fieldOf(hireView, 'team').value = team
    return drawStaff()
  }

  if (link.classList.contains('leave')) {
    fieldOf(leaveView, 'who').value = JSON.stringify([team, name])
    fieldOf(leaveView, 'how').value = 'retired'
    fieldOf(leaveView, 'reason').value = fieldOf(leaveView, 'replace').value = ''
    return drawLeave(true)
  }

  link.disabled = true

  try {
    const said = await post({
      staff: opening ? { act: 'close', team, opening } : { act: 'rehire', team, name },
    })

    await refresh().catch(() => {})
    popup(said)
  } catch (error) {
    popup(error.message, null, true)
  } finally {
    link.disabled = false
  }
})
drawStaff()
