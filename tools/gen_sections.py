# Regenerates bible/sections.json — where each reading-plan passage begins.
#
# Every possible break in a chapter is scored by how many independent traditions
# mark one there: a Berean Standard Bible section heading or Psalm 119 stanza (3),
# a Hebrew open/closed paragraph in the Westminster Leningrad Codex (2 / 1.5), an
# SBL Greek New Testament paragraph (2), a BSB paragraph (1). A cut may fall only
# where an ESV verse ends a sentence. A small dynamic programme then chooses each
# chapter's cuts, preferring passages of 6–12 verses (rising cost to 15, steep
# beyond), strong breaks, and not splitting a titled section. Passages never
# cross a chapter.
#
# Sources (clone them, then set the paths below):
#   https://github.com/usfm-bible/examples.bsb      (BSB, public domain)
#   https://github.com/LogosBible/SBLGNT             (CC BY 4.0)
#   https://github.com/openscriptures/morphhb        (WLC public domain; CC BY 4.0)
# Run: python3 tools/gen_sections.py
import re,glob,collections,json
import os,statistics
ESV_DIR=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','bible')
ESV=sorted(glob.glob(ESV_DIR+'/Bible_*.md'))
BSB=sorted(glob.glob('/home/user/usfm-bible/examples.bsb/*BSB.usfm'))
END=re.compile(r'[.?!][’”\'")\]]*$')
def esv(f):
    ch=collections.OrderedDict();c=None
    for line in open(f):
        m=re.match(r'## Chapter (\d+)',line)
        if m: c=int(m.group(1)); ch[c]=[]; continue
        m=re.match(r'(\d+)\. (.*)',line)
        if m and c: ch[c].append((int(m.group(1)),m.group(2).strip()))
    return ch
def bsb(f):
    sec=set();par=set();pend_s=pend_p=False;c=0
    for line in open(f,encoding='utf-8'):
        m=re.match(r'\\c (\d+)',line)
        if m: c=int(m.group(1))
        tag=re.match(r'\\(\w+)',line); t=tag.group(1) if tag else ''
        if t in('s','s1','ms','ms1','qa'): pend_s=True
        if t in('p','pi','pi1','pmo','b','pc','li','li1'): pend_p=True
        for v in re.findall(r'\\v (\d+)',line):
            v=int(v)
            if pend_s: sec.add((c,v))
            if pend_p or pend_s: par.add((c,v))
            pend_s=pend_p=False
    return sec,par
NT_SBL=['Matt','Mark','Luke','John','Acts','Rom','1Cor','2Cor','Gal','Eph','Phil','Col','1Thess','2Thess','1Tim','2Tim','Titus','Phlm','Heb','Jas','1Pet','2Pet','1John','2John','3John','Jude','Rev']
OT_WLC=['Gen','Exod','Lev','Num','Deut','Josh','Judg','Ruth','1Sam','2Sam','1Kgs','2Kgs','1Chr','2Chr','Ezra','Neh','Esth','Job','Ps','Prov','Eccl','Song','Isa','Jer','Lam','Ezek','Dan','Hos','Joel','Amos','Obad','Jonah','Mic','Nah','Hab','Zeph','Hag','Zech','Mal']
def sbl(name):
    s=open(f'/home/user/src/sblgnt/data/sblgnt/xml/{name}.xml',encoding='utf-8-sig').read()
    out=set()
    for m in re.finditer(r'<p>\s*<verse-number id="[^"]*? (\d+):(\d+)"',s): out.add((int(m.group(1)),int(m.group(2))))
    return out
vm={}
for m in re.finditer(r'wlc="(\w+)\.(\d+)\.(\d+)" kjv="\w+\.(\d+)\.(\d+)"',open('/home/user/src/morphhb/wlc/VerseMap.xml').read()):
    vm[(m.group(1),int(m.group(2)),int(m.group(3)))]=(int(m.group(4)),int(m.group(5)))
def mt(name):
    s=open(f'/home/user/src/morphhb/wlc/{name}.xml',encoding='utf-8').read()
    pe=set();sa=set()
    vs=[(m.start(),m.group(1),int(m.group(2)),int(m.group(3))) for m in re.finditer(r'<verse osisID="(\w+)\.(\d+)\.(\d+)"',s)]
    for i,(pos,b,c,v) in enumerate(vs):
        endp=vs[i+1][0] if i+1<len(vs) else len(s)
        chunk=s[pos:endp]
        if i+1<len(vs):
            nb,nc,nv=vs[i+1][1:]
            eng=vm.get((nb,nc,nv),(nc,nv))
            if 'x-pe' in chunk: pe.add(eng)
            elif 'x-samekh' in chunk: sa.add(eng)
    return pe,sa
def load():
    books=[]
    for i,(e,b) in enumerate(zip(ESV,BSB)):
        d={'file':e.split('/')[-1][:-3],'ch':esv(e)}
        d['sec'],d['par']=bsb(b)
        if i<39: d['pe'],d['sa']=mt(OT_WLC[i]); d['gp']=set()
        else: d['gp']=sbl(NT_SBL[i-39]); d['pe']=set(); d['sa']=set()
        books.append(d)
    return books

def ends(vs,i): return bool(END.search(vs[i][1])) and not (i+1<len(vs) and re.match(r'^[a-z]',vs[i+1][1]))
def strength(b,c,v):
    s=0
    if (c,v) in b['sec']: s+=3
    if (c,v) in b['pe']: s+=2
    if (c,v) in b['sa']: s+=1.5
    if (c,v) in b['gp']: s+=2
    if (c,v) in b['par']: s+=1
    return s
def lencost(L):
    if L<6: return (6-L)**2*1.5
    if L<=12: return 0
    c=(L-12)**2*0.6
    if L>15: c+=(L-15)*4
    return c
def dp_chapter(b,c,vs):
    n=len(vs)
    # candidate cut before index i (1..n-1)
    cand={}
    for i in range(1,n):
        if not ends(vs,i-1): continue
        cand[i]=strength(b,c,vs[i][0])
    secs=[i for i in range(1,n) if (c,vs[i][0]) in b['sec']]
    INF=1e18; best=[INF]*(n+1); prev=[-1]*(n+1); best[0]=0
    pts=[0]+sorted(cand)+[n]
    for j in pts[1:]:
        for i in pts:
            if i>=j: break
            L=j-i
            if L>40: continue
            cost=best[i]+lencost(L)
            cost+=sum(3 for s in secs if i<s<j)            # a titled story split across days
            if j<n: cost+= 3 - min(cand[j],5)                # weak cut costs more
            if cost<best[j]: best[j]=cost; prev[j]=i
    if best[n]>=INF: return [(0,n)]
    out=[];j=n
    while j>0: i=prev[j]; out.append((i,j)); j=i
    return out[::-1]

VERSION='3'
if __name__ == '__main__':
    bs=load(); out={}; L=[]
    for b in bs:
        starts=[]
        for c,vs in b['ch'].items():
            for a,z in dp_chapter(b,c,vs): starts.append(f"{c}:{vs[a][0]}"); L.append(z-a)
        out[b['file']]=' '.join(starts)
    out['_v']=VERSION   # must match RP_SECTIONS_V in index.html
    json.dump(out,open(ESV_DIR+'/sections.json','w'),separators=(',',':'))
    print('passages',len(L),'median',statistics.median(L),'6-15:',round(100*sum(6<=l<=15 for l in L)/len(L)),'%')
