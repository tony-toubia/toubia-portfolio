const weeks=[
  ['Sort like a scientist','Sort up to 20 pieces by shape, then by color. Which rule made more groups? Label your trays with numbers.'],
  ['Check the camera','Predict the count, scan a tray and check each guess. Tally misses. Try softer light and compare.'],
  ['Rare in our catalog','Which of two parts appears in fewer sets? Compare the exact colors, then all colors. Explain any change.'],
  ['Color predictions','Draw a brick ten times, putting it back each time. Compare with the color chart. Combine team results.'],
  ['Share a supply','Plan two builds together. Find the limiting piece. Return one project and explain why the choices changed.'],
  ['Bridge engineers','Use six bricks to cross a two-stud gap. Count how many extra bricks it supports. Try overlapping seams.'],
  ['Teach a partner','Build in secret. Give spoken steps to a partner with the same pieces. Compare and revise the instructions.'],
  ['Gallery day','Show one creation and one discovery. Recount the trays and explain what you would investigate next.']
];
function guide(real){
  return `<div class="tag">Leader guide · 8 meetings</div><h2>Your first 45 minutes</h2>
  <p>Use one school-approved device with an adult. Share the screen or print the activities. No accounts or student information needed.</p>
  <div class="actions"><button class="primary" data-do="print">Print leader guide</button><button class="outline" data-do="pack">Starter packing list</button></div>
  <h3>Set up a starter bin</h3><p>Bring your own bricks or try the sample bin. For 12 builders, aim for four trays of about 50 clean, intact pieces. Mix basic bricks, plates, slopes and a few surprises. Add a plain sheet and a cup for counted pieces at each table.</p>
  <p>Keep sets, borrowed pieces and donations separate. Ask the school to approve donations, devices and photography. Follow the school’s age and supervision guidelines.</p>
  <h3>Run the meeting</h3>
  <ol><li><b>0–5 min</b> Show the sample. Predict the most common color. Give each team a sorter, checker and builder.</li>
  <li><b>5–15 min</b> Try 5–10 pieces at a time. Use diffuse light, studs up, no stacking. Photograph only bricks. Confirm each match or add it by hand. Move counted pieces into the cup.</li>
  <li><b>15–25 min</b> Rotate roles. Compare predictions with Data detectives. Find one unusual piece and a set that uses it.</li>
  <li><b>25–40 min</b> Assign projects and print the parts checklists. No exact matches? Build a bridge or invent a creature.</li>
  <li><b>40–45 min</b> Share one result, return pieces to their trays and save a CSV to a school-approved location.</li></ol>
  <h3>Next Tuesday</h3><p>Use the same device and browser, or import the saved CSV once into an empty bin. Files add to existing counts. For manual imports use Part, Color, Quantity columns with Rebrickable IDs. The bin stays in this browser until cleared. Photos are processed locally and the app saves only counts and condition. Check the device camera roll separately.</p>
  <h3>Eight Tuesdays of discovery</h3>
  ${weeks.map(([title,text],i)=>`<article class="week"><b>${i+1}. ${title}</b><p>${text}</p></article>`).join('')}
  <h3>After class · adult leaders only</h3>
  <p>Get the organization’s permission. Use only donated spares the organization owns. Leave a reserve for future projects. Choose spare quantities and save a file with part IDs and counts.</p>
  <p>On an adult device, sign in to the StudForge test marketplace and open Bounty board → Compare club spares. Load the file to see possible matches privately. Check each against the physical bin. Results can overlap. This pilot has no payouts, kit credits or shipments.</p>
  ${real?'<div class="actions"><button class="primary" data-do="spares">Select spare pieces</button><button class="outline" data-do="clear">Clear club bin</button></div>':'<p>For spare review, open your actual club bin and add pieces first.</p>'}`;
}
function activities(index,report){
  const [name,text]=weeks[index],total=report.total;
  return `<div class="twocol"><section class="card"><h2>Choose a challenge</h2>
    ${weeks.map(([title],i)=>`<button class="line" data-do="challenge" data-key="${i}" aria-pressed="${i===index}"><b>0${i+1}</b><span>${title}</span> →</button>`).join('')}</section>
    <section class="card"><div class="tag">Team challenge · 0${index+1}</div><h2>${name}</h2>
    <p>${text}</p><h3>Try it with this bin</h3><p>${!total?'Start with the sample bin or add loose bricks.':[
      'Use '+Math.min(20,total)+' of your '+total+' pieces. What fraction did you sort?',
      'Check a tray of '+Math.min(8,total)+' pieces. What fraction did the scanner recognize?',
      'You have '+report.parts.length+' different entries in the current color mode. Pick one to investigate.',
      'You have '+report.colors.length+' color groups. How many times do you expect to draw the most common one?',
      'Share '+total+' pieces equally between three teams. How many are left over?',
      total>=6?'How many six-piece bridges can you try at once?':'Sketch your bridge. How many more pieces do you need?',
      'Try a design with three identical pairs. How many more pairs can you make?',
      'Count '+total+' pieces back into the bin. Which design used the fewest?'
    ][index]}</p><details><summary>Discuss together</summary><p>What was your prediction? What did you observe? Show one change you would make and explain why.</p></details>
    <button class="outline" data-do="challenge" data-key="${(index+1)%weeks.length}">Next challenge →</button></section></div>`;
}
function packing(){
  const items=[
    ['2 × 4 bricks',10,'3001'],['2 × 2 bricks',8,'3003'],['1 × 2 bricks',8,'3004'],
    ['1 × 1 bricks',4,'3005'],['2 × 4 plates',5,'3020'],['2 × 2 plates',5,'3022'],
    ['1 × 2 plates',4,'3023'],['2 × 2 slopes',4,'3039'],['Surprise pieces',2,'Your pick']
  ];
  return `<div class="tag">Brick Club · Packing slip</div><h2>One starter bin · 200 pieces</h2>
    <p>Pack four trays of 50 for four teams of three. Colors are flexible. This is a suggested mix for activities, separate from the 63-piece virtual example.</p>
    <button data-do="print" class="primary">Print packing list</button>
    <table><thead><tr><th>Piece</th><th>Part ID</th><th>Per tray</th><th>Full bin</th></tr></thead><tbody>
    ${items.map(([part,n,id])=>`<tr><td><label><input type="checkbox"> ${part}</label></td><td>${id}</td><td>${n}</td><td>${4*n}</td></tr>`).join('')}
    </tbody></table>
    <p>Choose several colors. Include at least six matching 2 × 4 bricks per tray. Pick surprises the group can compare or use in a design.</p>
    <h3>Before handing it over</h3><ul><li>Confirm the organization accepts used bricks and approves the contents for its group.</li>
    <li>Sort out damaged or unsuitable pieces. Follow the school’s cleaning guidelines. Pack four numbered bags, four plain sheets, four cups and the printed guide.</li>
    <li>Keep donated learning materials with the school. They are separate from any spares the organization later chooses to share.</li></ul>
    <p><b>First meeting</b> · Open StudForge → Brick Club → Start a club bin. Count actual quantities. Try one tray at a time.</p>`;
}
export {guide, activities, packing};
