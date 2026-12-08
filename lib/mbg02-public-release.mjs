/** Release 01 hard deny. No environment override. @param {string} path @param {string} method */
export function publicReleaseAllows(path,method){return path==="/api/mbg02-events"&&method==="GET";}
