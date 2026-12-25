#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <math.h>
#include <pthread.h>
#include <time.h>
#include <sys/mman.h>
#include "net.h"
#define ALL (2*TOTAL)
static inline int late2(uint64_t b){return ((b>>3)&(b>>2)&(b>>1)&0x1111111111111111ull)!=0;} // 16384以上がある
typedef struct{float v,e,a,p;}C; static C*N; static double T0,SECS=60; static pthread_mutex_t mu=PTHREAD_MUTEX_INITIALIZER; static long games=0,mvs=0,nf=0;static double sumS=0;static int cnt[20]; static long late=0;
static double now(){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
#define M (NT*8)
static inline float sum(const int*id){float s=0;for(int i=0;i<M;i++)s+=N[id[i]].v;return s;}
static inline void upd(const int*id,float err){float d=err/M;for(int i=0;i<M;i++){C*c=&N[id[i]];float lr=c->a>0?fabsf(c->e)/c->a:1;c->v+=lr*d;c->e+=d;c->a+=fabsf(d);}}
#define MAXH 200000
#define BK 40
#define PER 2000
static uint64_t pool[BK][PER]; static long pn[BK]; static uint64_t nearp[1<<14];static long nearn=0;
static long pool32=0,real32=0,shn=0;
static inline int total(uint64_t b){int s=0;for(int i=0;i<64;i+=4){int e=(b>>i)&15;if(e)s+=1<<e;}return s;}
static void*run(void*x){uint64_t r=(uint64_t)(size_t)x*77777+(uint64_t)time(0)*1000003; uint64_t*H=malloc(8L*MAXH);
 while(now()-T0<SECS){ uint64_t start=spawn(spawn(0,&r),&r); int fresh=1,shifted=0; 
  if(nx(&r)%4){ int hi=0;for(int i=0;i<BK;i++)if(pn[i]>20)hi=i; int k=nx(&r)%(hi+1); if(nx(&r)&1)k=hi/2+nx(&r)%(hi-hi/2+1); long c=pn[k]<PER?pn[k]:PER; if(c>0){start=pool[k][nx(&r)%c];fresh=0;} if(nx(&r)%2){k=4+nx(&r)%4;c=pn[k]<PER?pn[k]:PER;if(c>0){uint64_t p=pool[k][nx(&r)%c],nz=(p|p>>1|p>>2|p>>3)&0x1111111111111111ull;if(!late2(p)){start=p+nz;fresh=0;shifted=1;}} if((nx(&r)&1)&&nearn>100){uint64_t p=nearp[nx(&r)%(nearn<(1<<14)?nearn:1<<14)],nz=(p|p>>1|p>>2|p>>3)&0x1111111111111111ull;start=p+nz;fresh=0;shifted=1;}} }
  { uint64_t b=start; long sc=0;int m=0; int last[M];int has=0; int sm=total(b),bk=sm/2048;
   for(;;){ uint64_t cs[4];int gs[4],k=0,ids[4][M]; for(int d=0;d<4;d++){int g;uint64_t c=mv(b,d,&g);if(c==b)continue;cs[k]=c;gs[k]=g;idx(c,ids[k]);if(late2(c))for(int i=0;i<M;i++)ids[k][i]+=TOTAL;for(int i=0;i<M;i++)__builtin_prefetch(&N[ids[k][i]]);k++;}
    if(!k){if(has)upd(last,-sum(last));break;}
    int j=0;float bv=-1e30;for(int i=0;i<k;i++){float v=gs[i]+sum(ids[i]);if(v>bv){bv=v;j=i;}}
    if(has)upd(last,bv-sum(last)); memcpy(last,ids[j],sizeof last);has=1;sc+=gs[j];m++; uint64_t nb=spawn(cs[j],&r); sm=total(nb); b=nb; if(sm>=13000&&sm<16384&&!late2(b)&&!(nx(&r)&63))nearp[__sync_fetch_and_add(&nearn,1)&((1<<14)-1)]=b;
    if(sm/2048>bk){bk=sm/2048; if(bk<BK&&!(shifted&&bk<16)){long q=__sync_fetch_and_add(&pn[bk],1);pool[bk][q%PER]=b;}}
    if(m>=2000&&!fresh&&!(nx(&r)&2047))break; }
   int t=0;for(int i=0;i<64;i+=4){int e=(b>>i)&15;if(e>t)t=e;}
   pthread_mutex_lock(&mu);mvs+=m;if(fresh){games++;nf++;sumS+=sc;for(int e=1;e<=t;e++)cnt[e]++;}else{late++;if(t>=15){if(shifted)pool32++;else real32++;} if(shifted)shn++;}pthread_mutex_unlock(&mu);
  } } return 0;}
static void save(const char*f){char tmp[256];snprintf(tmp,256,"%s.tmp",f);FILE*h=fopen(tmp,"wb");fwrite(N,sizeof(C),ALL,h);fclose(h);rename(tmp,f);
 snprintf(tmp,256,"%s.v",f);h=fopen(tmp,"wb");float*b=malloc(4<<20);for(long i=0;i<ALL;i+=1<<20){for(long j=0;j<(1<<20);j++)b[j]=N[i+j].v;fwrite(b,4,1<<20,h);}free(b);fclose(h);}
int main(int n,char**v){SECS=atof(v[2]);init();N=aligned_alloc(1<<21,sizeof(C)*ALL);madvise(N,sizeof(C)*ALL,MADV_HUGEPAGE);memset(N,0,sizeof(C)*ALL);
 if(n>3){FILE*h=fopen(v[3],"rb");float*b=malloc(4L*TOTAL);for(int q=0;q<3;q++){if(fread(b,4,TOTAL,h)!=TOTAL)return 1;for(long i=0;i<TOTAL;i++)(&N[i].v)[q]=b[i];}free(b);fclose(h);}
 else{FILE*h=fopen(v[1],"rb");if(h){long k=fread(N,sizeof(C),ALL,h);fclose(h);if(k==TOTAL)for(long i=0;i<TOTAL;i++)N[TOTAL+i]=(C){N[i].v,0,0,0};else if(k!=ALL)return 1;}}
 if(getenv("OPT")){float o=atof(getenv("OPT"));long k=0;for(long i=0;i<TOTAL;i++)if(N[i].a==0){int c15=0,c14=0,z=0;for(int q=0;q<24;q+=4){int e=(i>>q)&15;c15+=e==15;c14+=e==14;z+=e==0;}if(c15==1||(c15==0&&c14==2)){N[i].v=o;k++;}}printf("optimistic %ld\n",k);fflush(stdout);}
 T0=now();pthread_t t[4];for(int i=0;i<4;i++)pthread_create(&t[i],0,run,(void*)(size_t)(i+1)); double last=T0,ls=T0;
 while(now()-T0<SECS){struct timespec q={5,0};nanosleep(&q,0);if(now()-last>=(SECS>600?60:15)){last=now();pthread_mutex_lock(&mu);printf("%.0fs games %ld (%ld late) moves %ldM mean %.0f",now()-T0,games,late,mvs/1000000,sumS/(nf?nf:1));for(int e=11;e<=15;e++)printf(" %d:%.1f%%",1<<e,100.0*cnt[e]/(nf?nf:1));printf(" shifted32768 %ld/%ld real32768 %ld bucket",pool32,shn,real32);shn=real32=0;for(int i=8;i<BK;i+=2)printf(" %ld",pn[i]);printf("\n");pool32=0;fflush(stdout);sumS=0;nf=0;memset(cnt,0,sizeof cnt);pthread_mutex_unlock(&mu);} if(now()-ls>1200){ls=now();save(v[1]);}}
 for(int i=0;i<4;i++)pthread_join(t[i],0);save(v[1]);return 0;}
