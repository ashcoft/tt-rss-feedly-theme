#!/usr/bin/env node
/**
 * Run a command once for every file a glob matches.
 *
 * Replaces @goenning/foreach-cli, whose glob is the unmaintained 6.x line the
 * dependency scanner reports (GHSA-c6wh-w8c3-cv3g) and which cannot be fixed
 * in place. Supports the options the build uses (-g/--glob, -x/--execute,
 * -i/--ignore) and the #{path}, #{name}, #{base}, #{dir}, #{ext} and #{root}
 * placeholders. Like foreach-cli, the path-derived placeholders come from
 * path.parse() of the file's absolute path.
 *
 * The template is split into arguments before the placeholders are filled and
 * the command runs without a shell, so a matched file name stays a single
 * argument whatever characters it contains.
 */
import { execFile } from 'node:child_process'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { globSync } from 'glob'

const { values } = parseArgs({
  options: {
    glob: { type: 'string', short: 'g' },
    execute: { type: 'string', short: 'x' },
    ignore: { type: 'string', short: 'i' },
  },
})

if (!values.glob || !values.execute) {
  console.error('usage: foreach.mjs -g GLOB -x COMMAND [-i IGNORE]')
  process.exit(2)
}

/** Split a command template into argv, honouring single and double quotes. */
function tokenize(template) {
  const tokens = []
  let token = ''
  let started = false
  let quote = null

  for (let i = 0; i < template.length; i += 1) {
    const char = template.charAt(i)

    if (quote) {
      if (char === quote) {
        quote = null
      } else if (
        char === '\\' &&
        quote === '"' &&
        i + 1 < template.length &&
        '"\\$`'.includes(template.charAt(i + 1))
      ) {
        i += 1
        token += template.charAt(i)
      } else {
        token += char
      }
      continue
    }

    if (char === "'" || char === '"') {
      quote = char
      started = true
    } else if (/\s/.test(char)) {
      if (started) {
        tokens.push(token)
        token = ''
        started = false
      }
    } else if (char === '\\' && i + 1 < template.length) {
      i += 1
      token += template.charAt(i)
      started = true
    } else {
      token += char
      started = true
    }
  }

  if (quote) throw new Error(`unterminated ${quote} quote in command template`)
  if (started) tokens.push(token)

  return tokens
}

const template = tokenize(values.execute)
if (template.length === 0) {
  console.error('foreach.mjs: empty command template')
  process.exit(2)
}

for (const file of globSync(values.glob, { ignore: values.ignore, nodir: true })) {
  const placeholders = new Map([['path', file], ...Object.entries(path.parse(path.resolve(file)))])
  const [program, ...args] = template.map((part) =>
    part.replace(/#{(\w+)}/g, (match, name) =>
      placeholders.has(name) ? placeholders.get(name) : match,
    ),
  )

  await new Promise((resolve, reject) => {
    execFile(program, args, (error, stdout, stderr) => {
      if (stdout) process.stdout.write(stdout)
      if (stderr) process.stderr.write(stderr)
      if (error) reject(error)
      else resolve()
    })
  }).catch((error) => {
    console.error(`foreach: command failed: ${program} ${args.join(' ')}`)
    console.error(error.message)
    process.exit(1)
  })
}
