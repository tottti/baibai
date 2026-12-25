# 使う見込みのある重みだけを残し、上位7ビット（段、形、1マス目）ごとに別の256段の目盛りで丸める。 src out 回数の下限
import numpy as np, sys, zlib
src,out,least=sys.argv[1],sys.argv[2],int(sys.argv[3]); G=1<<20; lv=256; pw=float(sys.argv[4]) if len(sys.argv)>4 else .8
K=np.fromfile('k.bin',dtype=np.uint32); V=np.fromfile(src,dtype=np.float32,count=1<<27); C=np.zeros(1<<27,np.uint8); B=np.zeros((128,256),np.float32); Q=np.zeros(1<<27,np.float32); se=0;sk=0
for g in range(128):
    v=V[g*G:(g+1)*G]; k=K[g*G:(g+1)*G]; use=(k>=least)&(v!=0)
    if use.sum()<2: continue
    x=v[use].astype(np.float64); w=k[use].astype(np.float64)**pw; o=np.argsort(x); x=x[o]; w=w[o]; cw=np.concatenate([[0],np.cumsum(w)]); cx=np.concatenate([[0],np.cumsum(w*x)])
    h,ed=np.histogram(x,bins=4000,weights=w); d=np.cumsum((h/h.sum())**(1/3)); b=np.interp((np.arange(lv-1)+.5)/(lv-1)*d[-1],np.concatenate([[0],d]),ed)
    for _ in range(40):
        e=np.concatenate([[0],np.searchsorted(x,(b[1:]+b[:-1])/2),[len(x)]]); n=cw[e[1:]]-cw[e[:-1]]; m=cx[e[1:]]-cx[e[:-1]]; b=np.sort(np.where(n>0,m/np.maximum(n,1e-9),b))
    order=np.argsort(np.abs(b)); B[g,1:len(b)+1]=b[order]; rank=np.empty(len(b),np.uint8); rank[order]=np.arange(1,len(b)+1); c=np.zeros(G,np.uint8); c[use]=rank[np.searchsorted((b[1:]+b[:-1])/2,v[use])]
    C[g*G:(g+1)*G]=c; q=B[g][c]; Q[g*G:(g+1)*G]=q; se+=((q-v)[use].astype(np.float64)**2*k[use]).sum(); sk+=k[use].sum(dtype=np.float64)
Q.tofile(out+'.v'); raw=B.astype('<f4').tobytes()+C.tobytes(); z=zlib.compressobj(9,zlib.DEFLATED,31);d=z.compress(raw)+z.flush();open(out+'.gz','wb').write(d);print('kept %.1f%% weighted err %.1f gz MB %.1f'%(100*np.mean(C>0),(se/sk)**.5,len(d)/1e6))
