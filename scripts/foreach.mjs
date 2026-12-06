#!/usr/bin/env node
/**
 * Run a shell command once for every file a glob matches.
 *
 * Replaces @goenning/foreach-cli, whose glob is the unmaintained 6.x line the
 * dependency scanner reports (GHSA-c6wh-w8c3-cv3g) and which cannot be fixed
 * in place. Supports the options the build uses (-g/--glob, -x/--execute,
 * -i/--ignore) and the #{path}, #{name}, #{base}, #{dir}, #{ext} and #{root}
 * placeholders.
 */
import { exec } from 'node:child_process'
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
  console.error("usage: foreach.mjs -g '<glob>' -x '<command>' [-i '<glob>']")
  process.exit(2)
}

const files = globSync(values.glob, { ignore: values.ignore, nodir: true })

function interpolate(file) {
  const placeholders = { path: file, ...path.parse(path.resolve(file)) }
  return values.execute.replace(/#{(\w+)}/g, (match, name) =>
    Object.hasOwn(placeholders, name) ? placeholders[name] : match,
  )
}

for (const file of files) {
  const command = interpolate(file)
  await new Promise((resolve, reject) => {
    exec(command, (error, stdout, stderr) => {
      if (stdout) process.stdout.write(stdout)
      if (stderr) process.stderr.write(stderr)
      if (error) reject(error)
      else resolve()
    })
  }).catch((error) => {
    console.error(`foreach: command failed: ${command}`)
    console.error(error.message)
    process.exit(1)
  })
}
