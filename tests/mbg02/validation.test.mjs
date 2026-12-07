import test from "node:test"
import assert from "node:assert/strict"
import { validate } from "../../lib/mbg02-validation.ts"
const cases=[
  [
    {
      "name": " Peserta  Demo ",
      "whatsapp": "+62 800-0000-0000",
      "instagram": "@Demo.MBG",
      "email": "DEMO@example.com "
    },
    {},
    {
      "name": "Peserta Demo",
      "whatsapp": "6280000000000",
      "instagram": "demo.mbg",
      "email": "demo@example.com"
    }
  ],
  [
    {
      "name": " Peserta  Demo ",
      "whatsapp": "080000000000",
      "instagram": "@Demo.MBG",
      "email": "DEMO@example.com "
    },
    {},
    null
  ],
  [
    {
      "name": " Peserta  Demo ",
      "whatsapp": "0812",
      "instagram": "@Demo.MBG",
      "email": "DEMO@example.com "
    },
    {
      "whatsapp": true
    },
    null
  ],
  [
    {
      "name": " ",
      "whatsapp": "+62 800-0000-0000",
      "instagram": "@Demo.MBG",
      "email": "DEMO@example.com "
    },
    {
      "name": true
    },
    null
  ],
  [
    {
      "name": " Peserta  Demo ",
      "whatsapp": "+62 800-0000-0000",
      "instagram": "https://instagram.com/demo",
      "email": "DEMO@example.com "
    },
    {
      "instagram": true
    },
    null
  ],
  [
    {
      "name": " Peserta  Demo ",
      "whatsapp": "+62 800-0000-0000",
      "instagram": "@Demo.MBG",
      "email": "x@"
    },
    {
      "email": true
    },
    null
  ],
  [
    {
      "name": " Peserta  Demo ",
      "whatsapp": "+62 800-0000-0000",
      "instagram": "",
      "email": ""
    },
    {},
    null
  ],
  [
    {
      "name": " Peserta  Demo ",
      "whatsapp": "abc6280000000000",
      "instagram": "@Demo.MBG",
      "email": "DEMO@example.com "
    },
    {
      "whatsapp": true
    },
    null
  ]
]
for(const [input, expected, values] of cases) test(JSON.stringify(input),()=>{const actual=validate(input);assert.deepEqual(Object.keys(actual.errors),Object.keys(expected));if(values)assert.deepEqual(actual.values,values)})
