# Regenerates bible/sections.json — reading-plan passage starts from the Berean
# Standard Bible's section headings (public domain), applied to the bundled ESV.
# Needs a clone of https://github.com/usfm-bible/examples.bsb at the BSB path below.
# Run from anywhere: python3 tools/gen_sections.py
import re,glob,json,collections
BSB=sorted(glob.glob('/home/user/usfm-bible/examples.bsb/*BSB.usfm'))
ESV=sorted(glob.glob('/home/user/prayer-card/bible/*.md'))
assert len(BSB)==66 and len(ESV)==66
END=re.compile(r'[.?!][’”\'")\]]*$')
def esv(f):
    ch=collections.OrderedDict();c=None
    for line in open(f):
        m=re.match(r'## Chapter (\d+)',line)
        if m: c=int(m.group(1)); ch[c]=[]; continue
        m=re.match(r'(\d+)\. (.*)',line)
        if m and c: ch[c].append((int(m.group(1)),m.group(2).strip()))
    return ch
def heads(f):
    st=set();pend=False;c=0
    for line in open(f,encoding='utf-8'):
        m=re.match(r'\\c (\d+)',line)
        if m: c=int(m.group(1))
        if re.match(r'\\(s1|s|ms1?) ',line): pend=True
        for v in re.findall(r'\\v (\d+)',line):
            if pend: st.add((c,int(v))); pend=False
    return st
def ends(vs,i):
    return bool(END.search(vs[i][1])) and not (i+1<len(vs) and re.match(r'^[a-z]',vs[i+1][1]))
out={};stats=[];books={}
for b,e in zip(BSB,ESV):
    file=e.split('/')[-1][:-3]; ch=esv(e); hs=heads(b); starts=[]
    for c,vs in ch.items():
        n=len(vs); cut=[0]+[i for i,(v,_) in enumerate(vs) if (c,v) in hs and i>0]
        segs=[(cut[i], (cut[i+1] if i+1<len(cut) else n)) for i in range(len(cut))]   # [a,b)
        # merge short
        m=[]
        for a,z in segs:
            if m and ((z-a)<5 or (m[-1][1]-m[-1][0])<5) and (z-m[-1][0])<=20: m[-1]=(m[-1][0],z)
            else: m.append((a,z))
        # split long at sentence ends
        fin=[]
        for a,z in m:
            L=z-a
            if L<=20: fin.append((a,z)); continue
            k=-(-L//14); cur=a
            for j in range(1,k):
                ideal=a+round(L*j/k)
                cands=[i+1 for i in range(cur+4, z-5) if ends(vs,i)]
                if not cands: break
                p=min(cands,key=lambda x:abs(x-ideal))
                if p<=cur: continue
                fin.append((cur,p)); cur=p
            fin.append((cur,z))
        for a,z in fin: starts.append(f"{c}:{vs[a][0]}"); stats.append(z-a)
    out[file]=' '.join(starts); books[file]=len(starts)
json.dump(out,open('/home/user/prayer-card/bible/sections.json','w'),separators=(',',':'))
import statistics,os
print('passages',len(stats),'median',statistics.median(stats),'<5',sum(s<5 for s in stats),'>20',sum(s>20 for s in stats),'max',max(stats),'bytes',os.path.getsize('/home/user/prayer-card/bible/sections.json'))
print({k:books[k] for k in ['Bible_41_Mark','Bible_43_John','Bible_50_Philippians','Bible_19_Psalms','Bible_01_Genesis']})
print(out['Bible_41_Mark'][:160])
