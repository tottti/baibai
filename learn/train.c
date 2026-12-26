// 自分どうしの対局から学ぶ。1局を終えてから、うしろへさかのぼって見込みを直す（TD(λ)、重みごとの学習率）
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <pthread.h>
#include <time.h>
#include <sys/mman.h>
#include "net.h"
#define ALL (NS*TOTAL)
typedef struct{float v,e,a;}C;static C*N;static double T0,SECS;static float LR=1,LAM=0.5;static int NEAR=0,ZC=0,ZLO=8;static int NTH=4;
static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER;static long games,mvs,nf,n15;static double sumS;static long wins=0;static int cnt[20];
static double now(){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static inline float sum(const uint32_t*id){float s=0;for(int i=0;i<M;i++)s+=N[id[i]].v;return s;}
static inline void upd(const uint32_t*id,float err){float d=err/M;const float q=LR;for(int i=0;i<M;i++){C*c=&N[id[i]];float lr=c->a>0?fabsf(c->e)/c->a:1;c->v+=q*lr*d;c->e+=d;c->a+=fabsf(d);}}
#define BK 40
#define PER 4000
static uint64_t pool[BK][PER];static long pn[BK];static uint64_t nearp[2][1<<14];static long nearn[2];static long zs[4],zw[4];
#define MAXH 60000
static int MIX[5]={10,55,70,0,0};
static uint64_t pick(int k,uint64_t*r){long c=pn[k]<PER?pn[k]:PER;return c>0?pool[k][nx(r)%c]:0;}
static void*run(void*x){uint64_t r=(uint64_t)(size_t)x*77777+(uint64_t)time(0)*1000003;uint64_t*H=malloc(8L*MAXH);int*RW=malloc(4L*MAXH);
 while(now()-T0<SECS){uint64_t start=spawn(spawn(0,&r),&r),p=0;int fresh=1,z=nx(&r)%100;
  int zone=0,won=0;/* 10%: 16384手前を1段上げる  次: 16384以上の盤  次: 6144〜16384の盤  残りは最初から */
  if(z<MIX[0]){if(nearn[0]>100){p=plus1(nearp[0][nx(&r)%(nearn[0]<(1<<14)?nearn[0]:1<<14)]);zone=1;}}
  else if(z<MIX[1]){p=pick(ZLO+nx(&r)%(16-ZLO),&r);zone=1;}
  else if(z<MIX[2]){p=pick(3+nx(&r)%5,&r);zone=2;}
  if(p){start=p;fresh=0;}
  uint64_t b=start;long sc=0;int m=0,sm=total(b),bk=sm/2048,sm0=sm,cut=0;
  for(;;){uint64_t cs[4];int gs[4],k=0;uint32_t ids[4][M];for(int d=0;d<4;d++){int g;uint64_t c=mv(b,d,&g);if(c==b)continue;cs[k]=c;gs[k]=g;idx(c,ids[k]);for(int i=0;i<M;i++)__builtin_prefetch(&N[ids[k][i]]);k++;}
   if(!k)break;int j=0;float bv=-1e30;for(int i=0;i<k;i++){float v=gs[i]+sum(ids[i]);if(v>bv){bv=v;j=i;}}
   H[m]=cs[j];RW[m]=gs[j];m++;sc+=gs[j];b=spawn(cs[j],&r);sm=total(b);
   if(gs[j]==32768)won++;if(has15(b)){b=canon(b);sm=total(b);bk=sm/2048;}
   if(!late2(b)&&sm>=13000&&sm<16384&&!(nx(&r)&63))nearp[0][__sync_fetch_and_add(&nearn[0],1)&((1<<14)-1)]=b;
   if(sm/2048>bk){bk=sm/2048;if(bk<BK){long q=__sync_fetch_and_add(&pn[bk],1);pool[bk][q%PER]=b;}}
   if(m>=MAXH){cut=1;break;}}
  if(m){uint32_t id[M],nid[M];float G,Vn;idx(H[m-1],id);if(cut){G=Vn=sum(id);}else{upd(id,-sum(id));G=0;Vn=sum(id);}
   for(int k=m-2;k>=0;k--){if(k>=6){uint32_t f[M];idx(H[k-6],f);for(int i=0;i<M;i++)__builtin_prefetch(&N[f[i]]);}
    float T=RW[k+1]+LAM*G+(1-LAM)*Vn;idx(H[k],nid);upd(nid,T-sum(nid));Vn=sum(nid);G=T;}}
  int t=0;for(int i=0;i<64;i+=4){int e=(b>>i)&15;if(e>t)t=e;}
  pthread_mutex_lock(&mu);mvs+=m;if(fresh){games++;nf++;sumS+=sc;wins+=won;if(won)t=15;for(int e=1;e<=t;e++)cnt[e]++;}else{zs[zone]++;zw[zone]+=zone==1?won:(won||t>=14);}pthread_mutex_unlock(&mu);}
 return 0;}
static void save(const char*f){char t[300];snprintf(t,300,"%s.tmp",f);FILE*h=fopen(t,"wb");if(!h||fwrite(N,sizeof(C),ALL,h)!=(size_t)ALL){fprintf(stderr,"save failed\n");exit(1);}fclose(h);rename(t,f);printf("saved %.0f\n",now()-T0);fflush(stdout);}
int main(int n,char**v){SECS=atof(v[2]);if(getenv("LAM"))LAM=atof(getenv("LAM"));if(getenv("ZC"))ZC=1;if(getenv("ZLO"))ZLO=atoi(getenv("ZLO"));if(getenv("NEAR"))NEAR=atoi(getenv("NEAR"));if(getenv("LR"))LR=atof(getenv("LR"));if(getenv("NTH"))NTH=atoi(getenv("NTH"));if(getenv("MIX"))sscanf(getenv("MIX"),"%d,%d,%d,%d",&MIX[0],&MIX[1],&MIX[2],&MIX[3]);init();
 N=aligned_alloc(1<<21,(sizeof(C)*ALL+(1<<21)-1)/(1<<21)*(1<<21));madvise(N,sizeof(C)*ALL,MADV_HUGEPAGE);memset(N,0,sizeof(C)*ALL);
 FILE*h=fopen(v[1],"rb");if(h){if(fread(N,sizeof(C),ALL,h)!=(size_t)ALL)return 1;fclose(h);}
 else if(n>3){h=fopen(v[3],"rb");if(fread(N,sizeof(C),2*TOTAL,h)!=(size_t)(2*TOTAL))return 1;fclose(h);}
 T0=now();pthread_t t[8];for(int i=0;i<NTH;i++)pthread_create(&t[i],0,run,(void*)(size_t)(i+1));double last=T0,ls=T0,every=SECS>1000?120:30;
 while(now()-T0<SECS){struct timespec q={2,0};nanosleep(&q,0);if(now()-last>=every){last=now();pthread_mutex_lock(&mu);printf("%.0fs games %ld moves %ldM | n %ld mean %.0f",now()-T0,games,mvs/1000000,nf,sumS/(nf?nf:1));for(int e=13;e<=15;e++)printf(" %d:%.1f%%",1<<e,100.0*cnt[e]/(nf?nf:1));printf(" wins/game %.3f | 1:%.3f/%ld 2:%.1f%%/%ld\n",(double)wins/(nf?nf:1),1.*zw[1]/(zs[1]+1),zs[1],100.*zw[2]/(zs[2]+1),zs[2]);wins=0;memset(zs,0,sizeof zs);memset(zw,0,sizeof zw);fflush(stdout);sumS=0;nf=0;n15=0;memset(cnt,0,sizeof cnt);pthread_mutex_unlock(&mu);}if(now()-ls>1800){ls=now();save(v[1]);}}
 for(int i=0;i<NTH;i++)pthread_join(t[i],0);save(v[1]);return 0;}
