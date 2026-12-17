(function(){
"use strict";
var REGIONS=["North America","Europe","Asia","Middle East","Latin America","Africa","Oceania"];
var TYPES=["International","Regional","Country-level"];
var TYPE_COL=["#4f46e5","#0ea5e9","#f59e0b"];
var TOPICS=[["heart_failure","Heart Failure"],["diabetes_mellitus","Diabetes Mellitus"],["glucose_metabolism_disorders","Glucose Metabolism Disorders"],["cardiology","Cardiology"],["endocrinology","Endocrinology"],["hiv","HIV"]];
var TOPIC_NAME={};TOPICS.forEach(function(t){TOPIC_NAME[t[0]]=t[1];});
var PAGE_SIZE=50;
var COLS={
 all:["Expert","Institution","Country","Type","Index","Points","Badge","Pubs","Citations","h-index","Trials","Sub-focus","Regions engagement","Languages Spoken","KLB Index Score/Rank","Disease Area Expertise","FMV"],
 profile:["Expert","Institution","Country","Type"],
 scores:["Expert","Index","Points","Badge","KLB Index Score/Rank","FMV"],
 metrics:["Expert","Pubs","Citations","h-index","Trials","Sub-focus"],
 engagement:["Expert","Regions engagement","Languages Spoken","Disease Area Expertise","FMV"]};
var NUMC={Index:1,Points:1,Pubs:1,Citations:1,"h-index":1};
var S=[],POOLS={},PROFILES=[],META={},EDGES=[],SUMMARY={},SNAP="",HIVF={len:{},pres:{},pres_unscored:[],len_trials:[]};
var st={view:"home",topic:"heart_failure",cols:"all",q:"",sort:"index",region:"all",country:"all",typ:"all",pg:0,pid:"0",list:"all"};

function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function fmt(n){return Number(n).toLocaleString("en-US");}
function nm(r){return S[r[1]];}
function fmv(x){return x>=80?"Tier 1":x>=70?"Tier 2":x>=60?"Tier 3":"Tier 4";}
function badge(p){return p===null?"n/a":p<0?"OpenAlex output #"+(-p)+" in country/global seed":p<=0.1?"Top 0.1% worldwide":p<=1?"Top 1% worldwide":"Top "+Math.ceil(p)+"% worldwide";}
function badgeCell(r){return r[18]===1?"Citation data incomplete":badge(r[17])+(r[18]===2?" · h5/CPP pending":"");}
function regs(r){return r[14].split("").map(function(d){return REGIONS[Number(d)];}).join(", ");}
function join(a){return a.map(function(i){return S[i];}).join(", ");}
function md(s){return esc(s).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>");}
function link(label,pi){return pi>=0?'<span class="lk" data-open="'+pi+'">'+esc(label)+'</span>':esc(label);}

/* ---------- view-only guards ---------- */
function editable(el){return el&&el.tagName&&(/^(input|textarea)$/i.test(el.tagName)||el.isContentEditable===true);}
function block(e){if(!editable(e.target))e.preventDefault();}
["copy","cut","contextmenu","dragstart","selectstart"].forEach(function(ev){document.addEventListener(ev,block,true);});
document.addEventListener("keydown",function(e){
  if(!(e.ctrlKey||e.metaKey))return;
  var k=(e.key||"").toLowerCase();
  if(["c","x","s","p","a","u"].indexOf(k)>=0&&!editable(e.target))e.preventDefault();
},true);
(function(){var w=document.querySelector(".eg-watermark"),h="";for(var i=0;i<18;i++)h+="<span>ExpertGrid · Confidential</span>";w.innerHTML=h;})();

/* ---------- chart helpers ---------- */
function bars(list,opt){
  opt=opt||{};var max=opt.max||Math.max.apply(null,list.map(function(b){return b.value;}))||1;
  return '<div class="bars">'+list.map(function(b,i){
    var w=Math.max(0,Math.min(100,100*b.value/max));
    return '<div class="r"><div>'+esc(b.label)+'</div><div class="t"><div class="f" style="width:'+w+'%"></div></div><div class="v">'+esc(b.display)+'</div></div>';
  }).join("")+'</div>';
}
function stacked(list,series){
  var max=Math.max.apply(null,list.map(function(b){return b.values.reduce(function(a,c){return a+c;},0);}))||1;
  var leg='<div class="legend">'+series.map(function(s,i){return '<span><i style="background:'+TYPE_COL[i]+'"></i>'+esc(s)+'</span>';}).join("")+'</div>';
  return leg+'<div class="bars">'+list.map(function(b){
    var tot=b.values.reduce(function(a,c){return a+c;},0);
    var segs=b.values.map(function(v,i){return '<div class="f" style="width:'+(100*v/max)+'%;background:'+TYPE_COL[i]+'" title="'+esc(series[i]+": "+v)+'"></div>';}).join("");
    return '<div class="r"><div>'+esc(b.label)+'</div><div class="t">'+segs+'</div><div class="v">'+esc(b.display)+'</div></div>';
  }).join("")+'</div>';
}
function table(cols,rows,numCols){
  return '<div class="tw"><table><thead><tr>'+cols.map(function(c){return '<th'+(numCols&&numCols[c]?' class="num"':'')+'>'+esc(c)+'</th>';}).join("")+'</tr></thead><tbody>'+
   rows.map(function(r){return '<tr>'+r.map(function(c,i){return '<td'+(numCols&&numCols[cols[i]]?' class="num"':'')+'>'+c+'</td>';}).join("")+'</tr>';}).join("")+'</tbody></table></div>';
}
function bl(items){return '<ul class="bl">'+items.map(function(i){return '<li>'+esc(i)+'</li>';}).join("")+'</ul>';}
function section(h,cap,body,id){return '<section'+(id?' id="sec-'+id+'"':'')+'><h2>'+esc(h)+'</h2>'+(cap?'<p class="cap">'+esc(cap)+'</p>':'')+body+'</section>';}
function seg(opts,cur,attr){return '<div class="seg">'+opts.map(function(o){return '<button data-'+attr+'="'+esc(o[0])+'"'+(o[0]===cur?' class="on"':'')+'>'+esc(o[1])+'</button>';}).join("")+'</div>';}
function network(rows,EDGES,label){
  var W=1200,H=560,cx=600,cy=280,R=220;
  var pts=rows.map(function(r,i){var a=2*Math.PI*i/rows.length-Math.PI/2;return{x:cx+R*Math.cos(a),y:cy+R*Math.sin(a),a:a,r:r};});
  var maxW=Math.max.apply(null,EDGES.map(function(e){return e[2];}));
  var s='<svg width="100%" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Co-authorship network among the top 25 '+esc(label||"Heart Failure")+' experts">';
  EDGES.forEach(function(e){s+='<line x1="'+pts[e[0]].x+'" y1="'+pts[e[0]].y+'" x2="'+pts[e[1]].x+'" y2="'+pts[e[1]].y+'" stroke="#4f46e5" stroke-opacity="'+(0.25+0.6*e[2]/maxW)+'" stroke-width="'+(1+5*e[2]/maxW)+'"/>';});
  pts.forEach(function(p){
    var right=Math.cos(p.a)>=0,lx=cx+(R+16)*Math.cos(p.a),ly=cy+(R+16)*Math.sin(p.a),last=nm(p.r).split(" ").slice(-1)[0];
    s+='<circle cx="'+p.x+'" cy="'+p.y+'" r="'+Math.max(3,4+(p.r[6]-50)/6)+'" fill="#4f46e5"/><text x="'+lx+'" y="'+(ly+5)+'" text-anchor="'+(right?"start":"end")+'" font-size="15" fill="#5b6475">'+esc(p.r[0]+". "+last)+'</text>';
  });
  return s+'</svg>';
}

/* ---------- HIV lists ---------- */
function inList(r){if(st.topic!=="hiv"||st.list==="all")return true;var m=st.list==="len"?HIVF.len:HIVF.pres;return m[String(r[0])]!==undefined;}
function lenCell(r){var x=HIVF.len[String(r[0])];if(!x)return"—";var t=[];if(x[0])t.push(x[0]+" lenacapavir paper"+(x[0]===1?"":"s")+(x[1]?" ("+x[1]+" first/last)":""));if(x[2])t.push("Trial lead: "+x[2]);return "Yes · "+t.join(" · ");}
function presCell(r){var x=HIVF.pres[String(r[0])];return x?"Yes ("+x+")":"—";}
/* ---------- derived data ---------- */
var allNames=null;
function totalPeople(){
  if(allNames===null){var m={};TOPICS.forEach(function(t){(POOLS[t[0]]||[]).forEach(function(r){m[nm(r).toLowerCase().replace(/[^a-z]/g,"")+"|"+S[r[3]]]=1;});});allNames=Object.keys(m).length;}
  return allNames;
}
var rankCache={};
function ranksFor(topic){
  if(rankCache[topic])return rankCache[topic];
  var rc={},cc={};
  return rankCache[topic]=POOLS[topic].map(function(r){var a=String(r[4]),b=String(r[3]);rc[a]=(rc[a]||0)+1;cc[b]=(cc[b]||0)+1;return[rc[a],cc[b]];});
}

/* ---------- Home ---------- */
function home(){
  var topic=st.topic,pool=POOLS[topic],ranks=ranksFor(topic),meta=META.meta[topic],sm=SUMMARY[topic];
  var f=st.q.trim().toLowerCase(),idx={index:6,points:7,pubs:8,cites:9,h:10,trials:11},k=idx[st.sort];
  var rows=pool.filter(function(r){
    return inList(r)&&(st.region==="all"||r[4]===Number(st.region))&&(st.country==="all"||S[r[3]]===st.country)&&(st.typ==="all"||r[5]===Number(st.typ))&&
    (!f||(nm(r)+" "+S[r[2]]+" "+S[r[3]]+" "+join(r[13])+" "+join(r[16])+" "+regs(r)+" "+join(r[15])).toLowerCase().indexOf(f)>=0);
  }).sort(function(a,b){return(b[k]-a[k])||(a[0]-b[0]);});
  var pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE)),page=Math.min(st.pg,pages-1),shown=rows.slice(page*PAGE_SIZE,page*PAGE_SIZE+PAGE_SIZE);
  var filtering=st.region!=="all"||st.country!=="all";
  var cm={};pool.forEach(function(r){if(S[r[3]]&&(st.region==="all"||r[4]===Number(st.region)))cm[S[r[3]]]=(cm[S[r[3]]]||0)+1;});
  var countryOpts='<option value="all">All countries</option>'+Object.keys(cm).sort(function(a,b){return cm[b]-cm[a]||a.localeCompare(b);}).map(function(c){return '<option value="'+esc(c)+'"'+(st.country===c?" selected":"")+'>'+esc(c+" ("+cm[c]+")")+'</option>';}).join("");
  var regionOpts='<option value="all">All regions</option>'+REGIONS.map(function(g,i){return '<option value="'+i+'"'+(st.region===String(i)?" selected":"")+'>'+esc(g+" ("+(sm.by_region[g]||0)+")")+'</option>';}).join("");
  var typeOpts='<option value="all">All types</option>'+TYPES.map(function(g,i){return '<option value="'+i+'"'+(st.typ===String(i)?" selected":"")+'>'+esc(g+" ("+(sm.by_type[g]||0)+")")+'</option>';}).join("");
  var sortOpts=[["index","KLB Index (0–100)"],["points","KLB Points"],["pubs","Publications"],["cites","Citations"],["h","h-index"],["trials","Clinical trials"]].map(function(o){return '<option value="'+o[0]+'"'+(st.sort===o[0]?" selected":"")+'>'+o[1]+'</option>';}).join("");
  var cols=(COLS[st.cols]||COLS.all).slice();if(topic==="hiv"&&(st.cols==="all"||st.cols==="profile"))cols=cols.concat(["Lenacapavir KOL","From presentation"]);
  function cell(c,r){switch(c){
    case"Expert":return link(nm(r),r[19]);
    case"Institution":return esc(S[r[2]]);
    case"Country":return esc(S[r[3]]||"Not resolved");
    case"Type":return TYPES[r[5]];
    case"Index":return r[6].toFixed(1);
    case"Points":return fmt(r[7]);
    case"Badge":return esc(badgeCell(r));
    case"Pubs":return fmt(r[8]);
    case"Citations":return fmt(r[9]);
    case"h-index":return String(r[10]);
    case"Trials":return r[11]+" ("+r[12]+" ongoing)";
    case"Sub-focus":return esc(join(r[13]));
    case"Regions engagement":return esc(regs(r));
    case"Languages Spoken":return esc(join(r[15])+" (est.)");
    case"KLB Index Score/Rank":{var rr=ranks[r[0]-1],s=r[6].toFixed(1)+" / #"+r[0];if(filtering&&r[4]>=0)s+=" · #"+rr[0]+" "+REGIONS[r[4]];if(filtering&&S[r[3]])s+=" · #"+rr[1]+" "+S[r[3]];return esc(s);}
    case"Disease Area Expertise":return esc(join(r[16]));
    case"FMV":return fmv(r[6]);
    case"Lenacapavir KOL":return esc(lenCell(r));
    case"From presentation":return esc(presCell(r));
    default:return"";}}
  var h='<p>'+esc("Global coverage: "+fmt(totalPeople())+" distinct experts across six boards, seeded region by region and country by country so that North America, Europe, Asia, the Middle East, Latin America, Africa and Oceania are all represented. Each expert's Index is a percentile score within the whole global pool of the board; rank within region and country appear when a Region or Country filter is set.")+'</p>';
  var cap=meta[0]?fmt(meta[0])+" PubMed records (MeSH Major Topic, 2021–2026) · "+fmt(meta[1])+" distinct authors · global scored pool of "+fmt(meta[3])+" experts from "+sm.countries+" countries":"Broad global pool: "+fmt(meta[3])+" experts from "+sm.countries+" countries, seeded from 2021–2026 output in the OpenAlex subfield (global and per country), scored on PubMed MeSH Major records";
  var lb=seg(TOPICS,topic,"topic")+
   '<div class="filters"><div><label>Search</label><input id="f-q" type="search" placeholder="Name, institution, country, focus" value="'+esc(st.q)+'"></div>'+
   '<div><label>Region</label><select id="f-region">'+regionOpts+'</select></div>'+
   '<div><label>Country</label><select id="f-country">'+countryOpts+'</select></div>'+
   '<div><label>Type</label><select id="f-typ">'+typeOpts+'</select></div>'+
   '<div><label>Sort by</label><select id="f-sort">'+sortOpts+'</select></div>'+
   (topic==="hiv"?'<div><label>HIV list</label><select id="f-list">'+[["all","All HIV KOLs ("+pool.length+")"],["len","Lenacapavir KOLs ("+Object.keys(HIVF.len).length+")"],["pres","From presentation ("+Object.keys(HIVF.pres).length+")"]].map(function(o){return '<option value="'+o[0]+'"'+(st.list===o[0]?" selected":"")+'>'+esc(o[1])+'</option>';}).join("")+'</select></div>':'')+'</div>'+
   seg([["all","All 17 columns"],["profile","Profile"],["scores","Scores"],["metrics","Metrics"],["engagement","Engagement"]],st.cols,"cols")+
   '<p>'+esc(fmt(rows.length)+" of "+fmt(pool.length)+" experts match · showing "+(rows.length?page*PAGE_SIZE+1:0)+"–"+Math.min(rows.length,page*PAGE_SIZE+PAGE_SIZE)+" · page "+(page+1)+" of "+pages+(filtering?" · KLB Index Score/Rank also shows rank within region and country":""))+'</p>'+
   table(cols,shown.map(function(r){return cols.map(function(c){return cell(c,r);});}),NUMC)+
   '<div class="pager"><button class="btn" data-pg="first"'+(page===0?" disabled":"")+'>First page</button><button class="btn" data-pg="prev"'+(page===0?" disabled":"")+'>Previous 50</button><button class="btn" data-pg="next"'+(page>=pages-1?" disabled":"")+'>Next 50</button><button class="btn" data-pg="last"'+(page>=pages-1?" disabled":"")+'>Last page</button></div>'+
   '<p class="muted">'+md("Column notes · **Type** (home region never counts; a region is engaged when at least 10% of the expert's 2021–2026 papers have a co-author there or 3+ of their trials have sites there): International = 3+ engaged non-home regions AND (40%+ of papers internationally co-authored, from at least 10 papers, OR leads a multinational trial with sites in 3+ regions); Regional = 1–2 engaged non-home regions, or 20%+ international share, or co-authors in 2+ other countries of the home region on 15%+ of papers each; Country-level = everyone else. **Regions engagement**: home region first, then engaged non-home regions (North America, Europe, Asia, Middle East, Latin America, Africa, Oceania). **Languages Spoken (est.)**: estimated from the country of affiliation and the expert's own PubMed affiliations (2021–2026), plus English as the working language; not self-reported. **KLB Index Score/Rank**: KLB Index and global rank in this board; with a Region or Country filter it adds rank within region and within country. **Disease Area Expertise**: top 2–3 disease areas from PubMed MeSH (OpenAlex topics when MeSH is sparse). **FMV**: tier from KLB Index (Tier 1 ≥ 80, Tier 2 70–79.9, Tier 3 60–69.9, Tier 4 below 60); no fee amounts, which need a rate card. **Badge**: \"h5/CPP pending\" means those two sub-scores sit at the pool median until the OpenAlex works pull reaches the expert.")+'</p>'+
   '<p class="muted">FMV fee costing: Fee = Hourly rate (by tier and country) × (prep hours + activity hours + travel hours × travel factor). <span class="lk" data-goto="how">See How it Works · FMV tiers &amp; fee costing method</span></p>'+
   '<p class="muted">'+esc("Pubs = topic publications 2021–2026; citations = OpenAlex career total; trials = ClinicalTrials.gov studies naming the expert. Names in blue open a profile. Community average KLB Points in this topic: "+(meta[2]!=null?meta[2]:"n/a (broad pool)")+".")+'</p>';
  h+=section("Leaderboard · "+TOPIC_NAME[topic],cap,lb);
  var cov=stacked(REGIONS.map(function(g){return{label:g,values:TYPES.map(function(y){return(sm.by_region_type[g]||{})[y]||0;}),display:String(sm.by_region[g]||0)};}),TYPES)+
   table(["Region","Experts"].concat(TYPES),REGIONS.map(function(g){return[g,String(sm.by_region[g]||0)].concat(TYPES.map(function(y){return String((sm.by_region_type[g]||{})[y]||0);}));}).concat([["<b>All regions</b>","<b>"+sm.total+"</b>"].concat(TYPES.map(function(y){return "<b>"+(sm.by_type[y]||0)+"</b>";}))]),{Experts:1,International:1,Regional:1,"Country-level":1});
  h+=section("Coverage by region and Type · "+TOPIC_NAME[topic],fmt(sm.total)+" experts · "+sm.countries+" countries · International "+(sm.by_type.International||0)+" · Regional "+(sm.by_type.Regional||0)+" · Country-level "+(sm.by_type["Country-level"]||0),'<div class="grid2"><div>'+cov.split('<div class="tw">')[0]+'</div><div><div class="tw">'+cov.split('<div class="tw">')[1]+'</div></div>');
  var t3=REGIONS.map(function(g,gi){var cells=[g];var top=pool.filter(function(r){return r[4]===gi;}).slice(0,3);[0,1,2].forEach(function(i){var r=top[i];cells.push(r?link(nm(r),r[19])+esc(" · "+(S[r[3]]||"")+" · "+r[6].toFixed(1)+" (#"+r[0]+")"):"—");});return cells;});
  h+=section("Top 3 per region · "+TOPIC_NAME[topic],"Ranked by KLB Index within the region; global rank in brackets. Names in blue open a profile.",table(["Region","#1","#2","#3"],t3));
  h+=section("Top 10 by KLB Index (global)","",bars(pool.slice(0,10).map(function(r){return{label:nm(r)+" · "+(S[r[3]]||""),value:r[6],display:r[6].toFixed(1)};}),{max:100}));
  h+=section("Top 5 profile cards","",'<div class="grid5">'+pool.slice(0,5).map(function(r){
    var items=[["Institution",esc(S[r[2]])],["Country",esc(S[r[3]])],["Type",TYPES[r[5]]],["KLB Index Score/Rank",r[6].toFixed(1)+" / #"+r[0]],["Badge",'<span class="badge">'+esc(badgeCell(r))+'</span>'],["Pubs / citations / h-index",fmt(r[8])+" / "+fmt(r[9])+" / "+r[10]],["Trials",r[11]+" ("+r[12]+" ongoing)"],["Regions engagement",esc(regs(r))],["Languages Spoken",esc(join(r[15])+" (est.)")],["Disease Area Expertise",esc(join(r[16]))],["FMV",fmv(r[6])]];
    return '<div class="card"><h4>'+r[0]+". "+esc(nm(r))+'</h4><dl>'+items.map(function(i){return '<dt>'+i[0]+'</dt><dd>'+i[1]+'</dd>';}).join("")+'</dl>'+(r[19]>=0?'<p><button class="btn" data-open="'+r[19]+'">Open profile</button></p>':'')+'</div>';
  }).join("")+'</div>');
  if(topic==="heart_failure")h+=section("Co-authorship network · top 25 Heart Failure","30 strongest links by shared HF papers 2021–2026; node size = KLB Index",network(POOLS.heart_failure.slice(0,25),EDGES,"Heart Failure"));
  if(topic==="hiv"){
    var lenRows=pool.filter(function(r){return HIVF.len[String(r[0])]!==undefined;});
    h+=section("Lenacapavir KOLs · "+lenRows.length+" experts","HIV board experts with 3+ lenacapavir PubMed papers, or 2+ with one as first or last author, or named as lead investigator on a lenacapavir study on ClinicalTrials.gov. Company employees are excluded. Ranked by HIV KLB Index. Use HIV list = Lenacapavir KOLs to filter the leaderboard.",
      table(["HIV rank","Expert","Institution","Country","Type","KLB Index","FMV","Lenacapavir evidence"],lenRows.map(function(r){var x=HIVF.len[String(r[0])];return["#"+r[0],link(nm(r),r[19]),esc(S[r[2]]),esc(S[r[3]]||"Not resolved"),TYPES[r[5]],r[6].toFixed(1),fmv(r[6]),esc((x[0]?x[0]+" papers, "+x[1]+" first/last":"")+(x[2]?(x[0]?" · ":"")+"Trial lead: "+x[2]:""))];}),{"KLB Index":1}));
    if(HIVF.len_trials.length)h+=section("Lenacapavir studies on ClinicalTrials.gov · "+HIVF.len_trials.length,"Industry studies list only a sponsor study director, so their investigators are found through the lenacapavir publications.",
      table(["NCT ID","Study","Status","Sponsor","Lead investigator","Site countries"],HIVF.len_trials.map(function(t){return[esc(t.nct),esc(t.name||"—"),esc(t.status.replace(/_/g," ").toLowerCase()),esc(t.sponsor),esc(t.lead||"Sponsor study director"),String(t.countries)];}),{"Site countries":1}));
    var pr=[];pool.forEach(function(r){var x=HIVF.pres[String(r[0])];if(x)pr.push([esc(x),link(nm(r),r[19]),esc(S[r[3]]||""),"#"+r[0],r[6].toFixed(1),fmv(r[6]),esc(lenCell(r))]);});
    HIVF.pres_unscored.forEach(function(u){pr.push([esc(u.name),esc(u.name)+" · From presentation (not scored)",esc(u.country),"","","",""]);});
    h+=section("Doctors from the presentation · "+pr.length,"All "+pr.length+" names in the Global HIV KOL presentation, matched by name and country to the scored HIV board. Blank cells are not scored; see the note below.",
      table(["Name in presentation","Matched expert","Country","HIV rank","KLB Index","FMV","Lenacapavir KOL"],pr,{"KLB Index":1})+HIVF.pres_unscored.map(function(u){return '<p class="muted">'+esc(u.name+": "+u.note)+'</p>';}).join(""));
    if(META.edges_hiv&&META.edges_hiv.length)h+=section("Co-authorship network · top 25 HIV","30 strongest links by shared HIV papers 2021–2026; node size = KLB Index",network(pool.slice(0,25),META.edges_hiv,"HIV"));
  }
  return h;
}

/* ---------- Profiles ---------- */
function profiles(){
  var p=PROFILES[Number(st.pid)]||PROFILES[0],prim=p.rk[0];
  var DIM_MAX=[30,25,20,15,10],DIM_NAME=["Publication impact","Citation metrics","Clinical and research leadership","Topic specificity and recency","Network and collaboration"];
  var last=p.n.split(" ").slice(-1)[0];
  var bio=p.n+" is affiliated with "+p.inst+(p.cc?" ("+p.cc+")":"")+". From 2021 to 2026 PubMed indexes "+p.tp[0]+" "+TOPIC_NAME[p.t0]+" publications with "+last+" as an author, "+p.tp[1]+" as first or last author"+(p.j.length?", most often in "+p.j.join(", "):"")+". "+(p.tp[3]>0?p.tp[3]+" of them are guidelines, consensus or scientific statements, and ":"")+p.tp[4]+" draw on registries or large real-world datasets. OpenAlex credits "+fmt(p.m[14])+" works with "+fmt(p.m[0])+" citations (h-index "+p.m[1]+"). ClinicalTrials.gov names "+last+" on "+p.tr[0]+" registered "+(p.tr[0]===1?"study":"studies")+" ("+p.tr[1]+" ongoing).";
  var sorted=PROFILES.map(function(x,i){return{v:String(i),l:x.n+" · "+(x.cc||"country not resolved")};}).sort(function(a,b){return a.l.localeCompare(b.l);});
  var h=section("Choose an expert",PROFILES.length+" profiles: the top 10 of every board plus the top 3 of every region in every board, plus, for HIV, every doctor from the presentation and the top 10 Lenacapavir KOLs. Every other expert is in the leaderboard.",
    '<select class="big" id="f-pid">'+sorted.map(function(o){return '<option value="'+o.v+'"'+(o.v===st.pid?" selected":"")+'>'+esc(o.l)+'</option>';}).join("")+'</select>');
  var ini=p.n.split(/\s+/).filter(Boolean).slice(0,2).map(function(w){return w[0];}).join("").toUpperCase();
  var head='<div class="prof-head"><span class="avatar">'+esc(ini)+'</span><span class="muted">'+esc(p.inst+" · "+p.sp+" · "+(p.cc||"country not resolved")+(p.rg?" · "+p.rg:""))+'</span>'+
    p.rk.map(function(r){return '<span class="badge">'+esc((r[4]===null?"#"+r[1]+" ":badge(r[4])+" · ")+TOPIC_NAME[r[0]])+'</span>';}).join("")+'</div>'+
    table(["Topic","Global rank","Rank in region","Rank in country","Type","Regions engagement","Languages Spoken","KLB Index Score/Rank","Disease Area Expertise","FMV"],p.rk.map(function(r){return[TOPIC_NAME[r[0]],"#"+r[1],r[5]===null?"—":esc("#"+r[5]+" "+p.rg),r[6]===null?"—":esc("#"+r[6]+" "+p.cc),r[7],esc(r[8]),esc(r[9]+" (est.)"),r[2].toFixed(1)+" / #"+r[1],esc(r[10]),r[11]];}))+'<p>'+esc(bio)+'</p>';
  h+=section(p.n,"",head);
  var dims=bars(p.dims.map(function(d,i){return{label:DIM_NAME[i],value:d/DIM_MAX[i],display:d.toFixed(1)+" / "+DIM_MAX[i]};}),{max:1});
  var rk=table(["Topic","Rank","Index","Points"],p.rk.map(function(r){return[TOPIC_NAME[r[0]],"#"+r[1]+" of "+fmt(POOLS[r[0]].length),r[2].toFixed(1),fmt(r[3])];}));
  h+='<div class="grid2"><div><h2>Score by dimension</h2><p class="cap">Primary board: '+esc(TOPIC_NAME[p.t0])+'</p>'+dims+'</div><div><h2>Rankings</h2>'+rk+'</div></div>';
  var m=p.m,nz=function(x,d){return x===null||x===undefined?(d||"—"):String(x);};
  var cit=table(["Metric","Value","Use"],[
   ["Total citations (OpenAlex)",fmt(m[0]),"Scored"],
   ["Citations per citable paper, 2021–25 works, capped",m[9]===null?"Pending (pool median used)":String(m[9]),"Scored"],
   ["h-index (career)",String(m[1]),"Scored"],
   ["h5 (works 2021–2025)",m[2]===null?"Pending (pool median used)":String(m[2]),"Scored"],
   ["Citation velocity CV",fmt(m[8])+(p.cvY?" (2025: "+fmt(p.cvY[0])+", 2024: "+fmt(p.cvY[1])+", 2023: "+fmt(p.cvY[2])+")":""),"Scored"],
   ["g5 / i10 / m-index",nz(m[3])+" / "+nz(m[4])+" / "+nz(m[5]),"Display"],
   ["Fractional h5",nz(m[6]),"Display"],
   ["Median citations per paper (2021–25)",nz(m[10]),"Display"],
   ["Field-normalized citation rate",nz(m[11],"n/a"),"Display"],
   ["Citations received 2023–25 / 2021–25",fmt(m[12]||0)+" / "+fmt(m[13]||0),"Display"]].map(function(r){return r.map(esc);}));
  var props=[["Topic publications",p.tp[0]+" ("+p.tp[1]+" first or last author)"],["Top-tier journal papers",String(p.tp[5])],["Guidelines and consensus",String(p.tp[3])],["Registry and big-data papers",String(p.tp[4])],["Clinical trials",p.tr[0]+" total, "+p.tr[1]+" ongoing, "+p.tr[2]+" ongoing Phase 2–4"],["Society roles",'<span class="badge">Not assessed</span>'],["Subspecialties",esc(p.sf.join(", ")||"—")],["Main journals",esc(p.j.join(", ")||"—")]];
  var pr=table(["Item","Value"],props.map(function(i){return[i[0],i[0]==="Society roles"?i[1]:(i[0]==="Subspecialties"||i[0]==="Main journals"?i[1]:esc(i[1]))];}));
  h+='<div class="grid2"><div><h2>Citation and h-index metrics</h2>'+cit+'</div><div><h2>Leadership and output</h2>'+pr+'</div></div>';
  var left="",right="";
  if(p.aff.length)left='<h2>Affiliation history (OpenAlex)</h2>'+table(["Institution","Years"],p.aff.map(function(a){return[esc(a[0]),a[1]===a[2]?String(a[1]):a[1]+"–"+a[2]];}));
  if(p.co.length)right='<h2>Network map by country</h2><p class="cap">Co-authored topic papers by co-author country, 2021–2026</p>'+bars(p.co.map(function(c){return{label:c[0],value:c[1],display:String(c[1])};}));
  if(left||right)h+='<div class="grid2"><div>'+left+'</div><div>'+right+'</div></div>';
  if(p.lp.length)h+=section("Latest publications","",'<div class="links">'+p.lp.map(function(x){return '<a href="https://pubmed.ncbi.nlm.nih.gov/'+encodeURIComponent(x[0])+'/" target="_blank" rel="noopener noreferrer"><b>'+esc(x[1])+'</b><small>PubMed · '+esc(x[3])+' · '+esc(x[2])+'</small></a>';}).join("")+'</div>');
  return h;
}

/* ---------- How it works / About ---------- */
function how(){
  var toc=[["Data and scope","data"],["Global pool and seeding","global"],["Score structure","structure"],["Citation rules","cites"],["Citation velocity","cv"],["h-index","h"],["Points and badges","points"],["Leaderboard columns","columns"],["KOL Type rule","type"],["FMV tiers & fee costing method","fmv"],["Limitations","limits"]];
  var h='<div class="toc">'+toc.map(function(t){return '<span data-scroll="'+t[1]+'">'+esc(t[0])+'</span>';}).join("")+'</div>';
  h+=section("Data and scope","",table(["Source","Used for"],[
   ["PubMed (NCBI E-utilities)","Topic scope, publications, authorship position, journals, MeSH sub-focus, affiliations, countries, guideline publication types"],
   ["NIH iCite","Citations per PMID for topic papers, first/last-author citations, field-normalized rate"],
   ["OpenAlex","Author IDs, career citations, citations by year, h-index, works 2021–2025 (h5, g5, CPP), institution history, per-country seeding of broad pools"],
   ["ClinicalTrials.gov API v2","Studies naming the expert as overall official, central contact or responsible investigator; status, phase and site countries"]].map(function(r){return r.map(esc);}))+
   '<p>'+esc('Topics use PubMed MeSH Major Topic, 2021–2026: "heart failure", "diabetes mellitus" (type 2 dominant) and "glucose metabolism disorders"; the HIV board uses "HIV Infections" OR "HIV" (MeSH Major Topic), with a Lenacapavir KOL flag from lenacapavir PubMed records and ClinicalTrials.gov lenacapavir studies, plus every doctor named in the Global HIV KOL presentation. Broad Cardiology and Endocrinology use the OpenAlex subfields 2705 and 2712 for seeding and "cardiovascular diseases" / "endocrine system diseases" MeSH Major records for scoring. Snapshot: '+SNAP+".")+'</p>',"data");
  h+=section("Global pool and seeding","",bl([
   "Topic boards: candidates are seeded in three layers from every author in the topic's PubMed records: the global top 150 by KLB Points; a quota per region (North America 120, Europe 60, Asia 60, Middle East 40, Latin America 40, Africa 30, Oceania 30); and a quota per country of at least 6, or more in proportion to the country's share of authors. Region and country seeds need at least 6 topic papers and 2 as first or last author.",
   "Broad boards: the global top 120 authors by 2021–2026 output in the OpenAlex subfield, plus each of 55 countries' top authors (at least 5, more in proportion to the country's share of works), counted only when the author's latest OpenAlex institution is in that country.",
   "Home country = the country of the expert's primary (first-listed) affiliation across their own PubMed records, with 2024+ records counted double; the broad boards use the most recent first/last-author affiliation. Hong Kong is shown separately from mainland China.",
   "Disambiguation: an author needs a forename; authors with several ORCIDs and no dominant one, or with affiliations split across countries, are excluded; common surnames (Chinese, Korean, Vietnamese, South Asian, Japanese, Iberian and others) need a dominant ORCID and a stable home country; and a common-surname author whose PubMed and OpenAlex home countries disagree is excluded. Excluded authors are counted in Limitations, never merged.",
   "Percentiles, the KLB Index and global rank are computed within each board's whole global pool. Rank within region and rank within country are the expert's position among pool members of the same region or country, in KLB Index order.",
   "Regions: North America (USA, Canada), Europe (incl. UK, Russia, Ukraine), Asia, Middle East (incl. Turkey, Iran, Egypt), Latin America, Africa, Oceania."]),"global");
  h+=section("Score structure: 100 points","",table(["Dimension","Points","Sub-metrics (points)"],[
   ["Publication impact","30","Topic pubs (7.5), first/last-author pubs (7.5), recency-weighted output W (7.5), top-tier journal pubs (7.5)"],
   ["Citation metrics","25","Total citations (7.5), citations per paper (5), h-index (6.25 = 4.0 h + 2.25 h5), citation velocity (6.25)"],
   ["Clinical and research leadership","20","Trials T = total + ongoing + 2 × ongoing Phase 2–4 (8), guideline authorship (6), registry/big-data papers (6); society roles not assessed"],
   ["Topic specificity and recency","15","Topic share of all 2021–26 pubs (5), topic pubs 2024–2026 (6), key sub-topic MeSH pubs such as HFpEF, SGLT2i, ARNI, GLP-1 (4)"],
   ["Network and collaboration","10","Distinct co-author countries (4), share of international papers (3), co-authorship degree within the pool (3)"]].map(function(r){return r.map(esc);}))+
   '<div class="eq">sub-score = pool percentile × points,  percentile = (below + 0.5 × ties) / N</div><div class="eq">W = Σ a × 0.85^(2026 − year),  a = 1.0 first/last author, 0.5 middle</div>'+
   '<p>'+esc("KLB Index = sum of sub-scores (0–100). Percentiles are within the board's whole global pool, which now spans established world leaders and leading national experts, so the same expert scores higher than in the earlier elite-only pool. Broad pools have no network or key sub-topic data; their index is rescaled from the 86 available points to 100. Top-tier journals: Eur Heart J, Circulation, JACC and its HF journal, Circ Heart Fail, Eur J Heart Fail, JAMA Cardiol, NEJM, Lancet, JAMA, BMJ, Nat Med, Nature Rev Cardiol and Endocrinol, Diabetes Care, Diabetologia, Diabetes, Lancet Diabetes Endocrinol, Cell Metab and others listed in METHODOLOGY.md.")+'</p>',"structure");
  h+=section("Citation counts","",bl([
   "Total citations (7.5 pts) = 7.5 × pool percentile of citations, using OpenAlex cited_by_count for works on the expert's OpenAlex author ID, verified against their PubMed papers.",
   "Self-citations are included; their share is not estimated. Errata, retraction notices and duplicates are excluded.",
   "Citations per paper (5 pts) = 5 × pool percentile of capped citations ÷ citable items (articles, reviews), over OpenAlex works 2021–2025.",
   "Each paper's citations are capped at the pool's 99th percentile. Experts with fewer than 20 citable papers get the pool median for this sub-score.",
   'If sources are missing or conflict by more than 25%, the expert is marked incomplete and citation sub-scores use the pool median. If the 2021–2025 works list has not been pulled yet (OpenAlex daily query budget), only h5 and CPP use the pool median and the Badge says "h5/CPP pending".',
   "Display only: median citations per paper, citations in the last 3 and 5 years, field-normalized rate (paper citations ÷ mean of same year and topic) and first/last-author citation counts."]),"cites");
  h+=section("Citation velocity","",'<div class="eq">CV = (1.0 × C₂₀₂₅ + 0.75 × C₂₀₂₄ + 0.5 × C₂₀₂₃) / 2.25</div><p>C is the citations the expert\'s works received in each calendar year, from OpenAlex counts_by_year. The current partial year is excluded. CV is scored as a pool percentile × 6.25 points; CV ÷ total works is shown as a per-paper figure but not ranked.</p>',"cv");
  h+=section("h-index","",'<div class="eq">h = max{ r : c_r ≥ r },  h-points = 4.0 × pct(h) + 2.25 × pct(h5)</div><p>'+esc("Standard h comes from OpenAlex for the expert's author ID, cross-checked with PubMed; h5 uses works published 2021–2025. Ties take the average percentile. Shown but not scored: g-index, i10, m-index (h ÷ years since first publication, only where the first year is already cached), fractional h5. Data are refreshed on request; this snapshot is dated "+SNAP+".")+'</p>',"h");
  h+=section("KLB Points and badges","",'<div class="eq">KLB Points = 3 × W + 2 × guidelines + topic citations / 20 + 5 × T</div><p>'+esc('KLB Points are an unbounded, SLR-style score. The community average is the mean over every author in the topic\'s PubMed records. Topic-board badges are percentiles of KLB Points among all those authors, so "Top 1% worldwide" is relative to the analyzed PubMed author pool. Broad-board badges show the expert\'s OpenAlex output rank in the global or country seed list. KLB Points are not comparable to ScienceLeadR\'s proprietary SLR score.')+'</p>',"points");
  h+=section("Leaderboard columns: Type, Regions, Languages, Disease Area, FMV","",'<p>'+esc("Every board shows 17 columns: Expert, Institution, Country, Type, Index, Points, Badge, Pubs, Citations, h-index, Trials, Sub-focus, Regions engagement, Languages Spoken, KLB Index Score/Rank, Disease Area Expertise, FMV. These are display fields and do not change the KLB Index or any rank. Filters: Region, Country and Type, plus search; results show 50 per page.")+'</p>'+bl([
   "Regions engagement: the home region first, then every engaged non-home region (at least 10% of the expert's 2021–2026 papers with a co-author affiliated there, or 3 or more of their ClinicalTrials.gov studies with sites there).",
   "Languages Spoken (est.): no public source lists languages. Estimate = English (working language) + main language of the displayed country + language of any country on at least 20% of the expert's own PubMed affiliation records, 2021–2026.",
   "KLB Index Score/Rank: index and global rank in the selected board, e.g. 94.9 / #1; with a Region or Country filter it adds the rank within region and within country.",
   "Disease Area Expertise: top 2–3 disease areas from PubMed MeSH of the expert's 2021–2026 papers; OpenAlex topics fill in when MeSH is sparse.",
   "FMV: tier only from KLB Index. Tier 1 ≥ 80, Tier 2 70–79.9, Tier 3 60–69.9, Tier 4 below 60. Monetary values require a client rate card."]),"columns");
  h+=section("KOL Type rule (v2, stricter)","",table(["Type","Rule"],[
   ["International","3 or more engaged non-home regions AND (at least 40% of papers have a co-author outside the home country, from at least 10 papers with affiliation data, OR the expert leads a multinational trial with sites in 3 or more regions)"],
   ["Regional","Not International, and any of: 1–2 engaged non-home regions; international share of 20% or more; or co-authors from 2 or more other countries of the home region, each on at least 15% of papers"],
   ["Country-level","Everyone else"]].map(function(r){return r.map(esc);}))+
   '<p>'+esc("A region is engaged when at least 10% of the expert's 2021–2026 papers (with affiliation data) have a co-author there, or 3 or more of their trials have sites there. The home region never counts. The suggested 15% threshold was tested and tuned down to 10%: at 15% leaders such as Stefan Anker and Marco Metra fell to Regional because a third region (Asia, Latin America or Oceania) sat just under 15% of their papers. Topic boards use the expert's topic papers; broad boards use up to 80 of their most recent papers.")+'</p>',"type");
  h+=section("FMV tiers & fee costing method","",'<p>FMV (fair market value) is shown as a tier only. The tier comes from the expert\'s KLB Index; a higher tier means wider influence and justifies a higher hourly rate.</p>'+
   table(["FMV tier","KLB Index"],[["Tier 1","80 or above"],["Tier 2","70–79.9"],["Tier 3","60–69.9"],["Tier 4","Below 60"]])+
   '<p>Fee formula:</p><div class="eq">Fee = Hourly rate (by tier and country) × (prep hours + activity hours + travel hours × travel factor)</div>'+
   bl(["Hourly rate: set per tier, with each lower tier typically about 15–25% below the one above, then adjusted by country (for example, US, EU, Japan and India rates differ).",
   "Activity types each have standard prep and delivery hours: advisory board, speaker talk, consulting, trial steering committee, manuscript work.",
   "Travel time is usually paid at a reduced share, often 50%, and is often capped. Companies also commonly set an annual cap per expert and a minimum and maximum fee per engagement."])+
   '<div class="callout"><b>ILLUSTRATIVE EXAMPLE RATES, not benchmarks.</b> Tier 1 500/hr, Tier 2 400, Tier 3 325, Tier 4 250. A Tier 1 expert on a half-day advisory board with 2 h prep, 4 h on the day and 6 h travel at 50%: 500 × (2 + 4 + 3) = 4,500.</div>'+
   '<p>Actual rates must come from the client\'s or company\'s FMV rate card, set by compliance or an FMV vendor. This site shows tiers only until a rate card is supplied. Because the global pool widens the percentile base, more experts now reach Tier 1 than in the earlier elite-only pool.</p>',"fmv");
  h+=section("Limitations","",bl([
   "Disambiguation exclusions (not merged): Heart Failure 133, Diabetes Mellitus 588, Glucose Metabolism Disorders 584 candidate authors, mostly common surnames with several ORCIDs or split home countries; Asian, Iberian and Latin American experts with very common names are under-represented as a result.",
   "Citation data incomplete (split or merged OpenAlex profile, citation sub-scores at the median): HF 75, DM 77, GMD 71, Cardiology 0, Endocrinology 0.",
   "Thin regions: HF Africa 7; Cardiology Oceania 10; Endocrinology Oceania 10. PubMed MeSH output from these regions is small, so pools there are as large as the evidence allows.",
   "Broad boards match PubMed records by author name (with a country filter for common surnames); the name match can miss name variants or add namesakes, and such rows are flagged.",
   "Type and Regions engagement rely on PubMed affiliations; papers without affiliation data are skipped, and ClinicalTrials.gov rarely lists site investigators, so trial counts and trial regions are lower bounds.",
   "Languages are estimates. Society leadership roles are not assessed. Newest 2026 papers may lack MeSH indexing.",
   "h5 and CPP were pulled from OpenAlex works 2021–2025 for every expert on the Cardiology and Endocrinology boards. HIV board (snapshot 17 Dec 2026): h5 and CPP were pulled for the top-priority experts within the daily OpenAlex budget; the rest show h5/CPP pending and are scored at the pool median for those two sub-scores. Lenacapavir industry studies list only a sponsor study director, so Lenacapavir KOLs come mainly from publications. One presentation name (M. A. Wainberg) could not be scored."]),"limits");
  return h;
}
function about(){
  return section("About Us","",'<p>'+esc("ExpertGrid-KOL Leader Board ranks key opinion leaders in Cardiology, Endocrinology and HIV worldwide with a transparent, reproducible method inspired by ScienceLeadR-style expert profiles. It is an independent prototype and is not affiliated with ScienceLeadR. Coverage is global: "+fmt(totalPeople())+" distinct experts across six boards, drawn from North America, Europe, Asia, the Middle East, Latin America, Africa and Oceania, each tagged as an International, Regional or Country-level KOL. Every figure comes from public scholarly sources (PubMed, NIH iCite, OpenAlex and ClinicalTrials.gov) pulled on "+SNAP+". Rankings and single profiles can be regenerated on request, and the full method is in How it Works.")+'</p>');
}

/* ---------- render + events ---------- */
var main=document.getElementById("main");
function render(keepFocus){
  var focusId=keepFocus&&document.activeElement&&document.activeElement.id,pos=null;
  if(focusId&&document.activeElement.selectionStart!=null)pos=document.activeElement.selectionStart;
  main.innerHTML=st.view==="home"?home():st.view==="profiles"?profiles():st.view==="how"?how():about();
  Array.prototype.forEach.call(document.querySelectorAll("#tabs button"),function(b){b.className=b.getAttribute("data-view")===st.view?"on":"";});
  if(focusId){var el=document.getElementById(focusId);if(el){el.focus();if(pos!=null&&el.setSelectionRange)try{el.setSelectionRange(pos,pos);}catch(e){}}}
}
function setView(v,pid){st.view=v;if(pid!==undefined)st.pid=String(pid);render();window.scrollTo(0,0);try{history.replaceState(null,"","#"+v);}catch(e){}}
document.getElementById("tabs").addEventListener("click",function(e){var b=e.target.closest("button");if(b)setView(b.getAttribute("data-view"));});
main.addEventListener("click",function(e){
  var t=e.target.closest("[data-open],[data-topic],[data-cols],[data-pg],[data-goto],[data-scroll]");if(!t)return;
  if(t.hasAttribute("data-open")){setView("profiles",t.getAttribute("data-open"));return;}
  if(t.hasAttribute("data-goto")){setView(t.getAttribute("data-goto"));return;}
  if(t.hasAttribute("data-scroll")){var el=document.getElementById("sec-"+t.getAttribute("data-scroll"));if(el)el.scrollIntoView({behavior:"smooth"});return;}
  if(t.hasAttribute("data-topic")){st.topic=t.getAttribute("data-topic");st.country="all";st.pg=0;st.list="all";}
  if(t.hasAttribute("data-cols"))st.cols=t.getAttribute("data-cols");
  if(t.hasAttribute("data-pg")){var pages=Math.max(1,Math.ceil(currentRows()/PAGE_SIZE)),a=t.getAttribute("data-pg"),pg=Math.min(st.pg,pages-1);st.pg=a==="first"?0:a==="prev"?Math.max(0,pg-1):a==="next"?Math.min(pages-1,pg+1):pages-1;}
  render();
});
function currentRows(){
  var pool=POOLS[st.topic],f=st.q.trim().toLowerCase();
  return pool.filter(function(r){return inList(r)&&(st.region==="all"||r[4]===Number(st.region))&&(st.country==="all"||S[r[3]]===st.country)&&(st.typ==="all"||r[5]===Number(st.typ))&&(!f||(nm(r)+" "+S[r[2]]+" "+S[r[3]]+" "+join(r[13])+" "+join(r[16])+" "+regs(r)+" "+join(r[15])).toLowerCase().indexOf(f)>=0);}).length;
}
main.addEventListener("input",function(e){if(e.target.id==="f-q"){st.q=e.target.value;st.pg=0;render(true);}});
main.addEventListener("change",function(e){
  var id=e.target.id,v=e.target.value;
  if(id==="f-region"){st.region=v;st.country="all";st.pg=0;}
  else if(id==="f-country"){st.country=v;st.pg=0;}
  else if(id==="f-typ"){st.typ=v;st.pg=0;}
  else if(id==="f-sort"){st.sort=v;st.pg=0;}
  else if(id==="f-list"){st.list=v;st.pg=0;}
  else if(id==="f-pid"){st.pid=v;}
  else return;
  render();
});

/* ---------- load data ---------- */
function get(u){return fetch(u,{cache:"no-cache"}).then(function(r){if(!r.ok)throw new Error(u+" "+r.status);return r.json();});}
Promise.all([get("data/strings.json"),get("data/meta.json"),get("data/profiles.json")].concat(TOPICS.map(function(t){return get("data/pool_"+t[0]+".json");})).concat([get("data/hiv_flags.json")])).then(function(res){
  HIVF=res[3+TOPICS.length];
  S=res[0];META=res[1];EDGES=META.edges;SUMMARY=META.summary;SNAP=META.snapshot;PROFILES=res[2];
  TOPICS.forEach(function(t,i){POOLS[t[0]]=res[3+i];});
  var h=(location.hash||"").replace("#","");if(["home","profiles","how","about"].indexOf(h)>=0)st.view=h;
  document.getElementById("tagline").textContent="Global KOL rankings · Cardiology, Endocrinology and HIV · 7 regions · snapshot "+SNAP+(META.snapshot_hiv?" · HIV board "+META.snapshot_hiv:"");
  render();
}).catch(function(err){main.innerHTML='<p class="muted">Could not load the leaderboard data. '+esc(err.message)+'</p>';});
})();
