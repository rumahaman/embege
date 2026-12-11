const rows={DMK:{slots:["19.00–20.00 Roch Barik","20.00–21.00 The Week","21.00–End Aldy Amis"]},MDN:{slots:["19.30–20.00 Daniel Rumbekwan","20.00–End Aldy Amis"]},SBY:{slots:["19.30–20.00 SAGDS","20.00–End Aldy Amis"]},TSK:{slots:["19.30–19.45 Puisi","19.45–End Aldy Amis"]},SKB:{slots:["20.00–End Aldy Amis"]},BGR:{slots:["19.30–20.00 Dhomino","20.00–20.30 Suara Budi","20.30–End Aldy Amis"]}};
/** @param {string} code */
export function rundownFor(code){return Object.hasOwn(rows,code)?rows[code]:null}
