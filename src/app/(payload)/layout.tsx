/* THIS FILE WAS GENERATED AUTOMATICALLY BY PAYLOAD. */
/* DO NOT MODIFY IT BECAUSE IT COULD BE REWRITTEN AT ANY TIME. */
import config from '@payload-config'
import '@payloadcms/next/css'
import type { ServerFunctionClient } from 'payload'
import { handleServerFunctions, RootLayout } from '@payloadcms/next/layouts'
import React from 'react'

import { requireAdminSession } from '@/auth/adminGate'

import { importMap } from './admin/importMap.js'
import '@fontsource-variable/plus-jakarta-sans'
import './custom.scss'
import './nav-icons.scss'

type Args = {
  children: React.ReactNode
}

const serverFunction: ServerFunctionClient = async function (args) {
  'use server'
  return handleServerFunctions({
    ...args,
    config,
    importMap,
  })
}

// Local change: checked before anything streams, so visitors get a real 307 to the step they still
// need. Only fully signed-in (password + MFA), active staff reach the admin UI.
const Layout = async ({ children }: Args) => {
  await requireAdminSession()
  return (
    <RootLayout config={config} importMap={importMap} serverFunction={serverFunction}>
      {children}
    </RootLayout>
  )
}

export default Layout
