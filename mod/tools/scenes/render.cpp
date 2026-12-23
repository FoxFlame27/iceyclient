// Path tracer for the menu's places. g++ -O3 -march=native -ffast-math -fopenmp
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <string>
#include <algorithm>
#include <map>
#include <cstring>
#include <cstdint>
using namespace std; typedef float F;
struct V{F x,y,z;V(F a=0):x(a),y(a),z(a){}V(F a,F b,F c):x(a),y(b),z(c){}};
static V operator+(V a,V b){return V(a.x+b.x,a.y+b.y,a.z+b.z);}static V operator-(V a,V b){return V(a.x-b.x,a.y-b.y,a.z-b.z);}
static V operator*(V a,V b){return V(a.x*b.x,a.y*b.y,a.z*b.z);}static V operator*(V a,F b){return V(a.x*b,a.y*b,a.z*b);}
static F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}static V cross(V a,V b){return V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
static F len(V a){return sqrtf(dot(a,a));}static V norm(V a){return a*(1/len(a));}static V mix(V a,V b,F t){return a+(b-a)*t;}
static F cl(F x,F a=0,F b=1){return x<a?a:x>b?b:x;}static F ss(F a,F b,F x){x=cl((x-a)/(b-a));return x*x*(3-2*x);}
struct Tex{int w,h,kind;vector<uint8_t>p;V avg;};struct Q{V p,u,v,n;int t,a[4],tint,sky,blk,emit,face,fl;F uu,vv;bool thin,water,leaf,ghost=false;V tc;};
vector<Tex>T;vector<Q>q;
struct N{V lo,hi;int l,r,s,c;};vector<N>B;vector<int>ix;
static V hexv(const char*h){int x=strtol(h,0,16);auto f=[](int c){return powf(c/255.f,2.2f);};return V(f(x>>16&255),f(x>>8&255),f(x&255));}
struct Rng{uint64_t s;F f(){s^=s<<13;s^=s>>7;s^=s<<17;return (s>>40)/16777216.f;}};
int build(int s,int e){N n;n.lo=V(1e9);n.hi=V(-1e9);V cl0(1e9),ch(-1e9);for(int i=s;i<e;i++){Q&a=q[ix[i]];for(int k=0;k<4;k++){V c=a.p+a.u*F(k&1)+a.v*F(k>>1);
 n.lo=V(min(n.lo.x,c.x),min(n.lo.y,c.y),min(n.lo.z,c.z));n.hi=V(max(n.hi.x,c.x),max(n.hi.y,c.y),max(n.hi.z,c.z));}V m=a.p+(a.u+a.v)*.5f;cl0=V(min(cl0.x,m.x),min(cl0.y,m.y),min(cl0.z,m.z));ch=V(max(ch.x,m.x),max(ch.y,m.y),max(ch.z,m.z));}
 n.lo=n.lo-V(1e-3f);n.hi=n.hi+V(1e-3f);int id=B.size();n.s=s;n.c=e-s;n.l=n.r=-1;B.push_back(n);if(e-s<=4)return id;V d=ch-cl0;int ax=d.x>d.y?(d.x>d.z?0:2):(d.y>d.z?1:2);if(max(d.x,max(d.y,d.z))<1e-4f)return id;
 int m=(s+e)/2;nth_element(ix.begin()+s,ix.begin()+m,ix.begin()+e,[&](int a,int b){V x=q[a].p+(q[a].u+q[a].v)*.5f,y=q[b].p+(q[b].u+q[b].v)*.5f;return ax==0?x.x<y.x:ax==1?x.y<y.y:x.z<y.z;});
 int l=build(s,m),r=build(m,e);B[id].l=l;B[id].r=r;B[id].c=0;return id;}
struct H{F t;int i;F a,b;};
static bool texel(const Q&k,F a,F b,V&c,F&al){Tex&t=T[k.t];bool whole=k.fl&8;F un=whole?1:t.w/16.f;int x=min(t.w-1,max(0,int((k.a[0]+a*k.a[2])*un))),y=min(t.h-1,max(0,int((k.a[1]+b*k.a[3])*un)));uint8_t*p=&t.p[(y*t.w+x)*4];
 static F lut[256];static bool ok=false;if(!ok){for(int i=0;i<256;i++)lut[i]=powf(i/255.f,2.2f);ok=true;}
 al=p[3]/255.f;c=V(lut[p[0]],lut[p[1]],lut[p[2]])*k.tc;if(al<.1f){if(k.leaf){c=t.avg*k.tc*.45f;al=1;return true;}return false;}return true;}
// mode 0: camera (faces seen from behind are skipped), 1: any
static bool hit(V o,V d,F tm,H&h,int mode,bool any,bool skipWater){V iv(1/(fabsf(d.x)<1e-9f?1e-9f:d.x),1/(fabsf(d.y)<1e-9f?1e-9f:d.y),1/(fabsf(d.z)<1e-9f?1e-9f:d.z));h.t=tm;h.i=-1;int st[64],sp=0;st[sp++]=0;
 while(sp){N&n=B[st[--sp]];F a=(n.lo.x-o.x)*iv.x,b=(n.hi.x-o.x)*iv.x,c=(n.lo.y-o.y)*iv.y,e=(n.hi.y-o.y)*iv.y,f=(n.lo.z-o.z)*iv.z,g=(n.hi.z-o.z)*iv.z;
  F t0=max(max(min(a,b),min(c,e)),min(f,g)),t1=min(min(max(a,b),max(c,e)),max(f,g));if(t1<max(t0,0.f)||t0>h.t)continue;
  if(n.l>=0){st[sp++]=n.l;st[sp++]=n.r;continue;}
  for(int k=0;k<n.c;k++){int id=ix[n.s+k];Q&x=q[id];if(mode==0&&x.ghost)continue;F dn=dot(d,x.n);if(fabsf(dn)<1e-7f)continue;if(mode==0&&dn>0&&!x.thin&&!x.water)continue;if(skipWater&&x.water)continue;F t=dot(x.p-o,x.n)/dn;if(t<1e-4f||t>=h.t)continue;V r=o+d*t-x.p;
   F aa=dot(r,x.u)*x.uu,bb=dot(r,x.v)*x.vv;if(aa<-1e-4f||bb<-1e-4f||aa>1.0001f||bb>1.0001f)continue;aa=cl(aa,0,.9999f);bb=cl(bb,0,.9999f);V co;F al;if(!texel(x,aa,bb,co,al))continue;h.t=t;h.i=id;h.a=aa;h.b=bb;if(any)return true;}}
 return h.i>=0;}
// ── light ──
V sunD,sunC,skyT,skyH,fogC;F fogDen=0.012f,sunSize=.02f,shaft=1,expo=1,cloud=.5f,lampK=1,hillK=1,mist=0,waterY=-1e9,starsK=0,groundY=0;V hillC;int hills=1;uint32_t seed=1;
static F hsh(int x,int y){uint32_t h=x*374761393u+y*668265263u+seed*1274126177u;h=(h^(h>>13))*1274126177u;return ((h^(h>>16))&0xffffff)/16777216.f;}
static F vn(F x,F y){int i=floorf(x),j=floorf(y);F a=x-i,b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);return (hsh(i,j)*(1-a)+hsh(i+1,j)*a)*(1-b)+(hsh(i,j+1)*(1-a)+hsh(i+1,j+1)*a)*b;}
static F fbm(F x,F y,int o=5){F s=0,a=.5f;for(int i=0;i<o;i++){s+=a*vn(x,y);x=x*2.03f+17.1f;y=y*2.03f+9.2f;a*=.5f;}return s;}
static V sky(V d,bool cam){F y=max(d.y,0.f);F mu=cl(dot(d,sunD),-1,1);V c=mix(skyH,skyT,1-expf(-y*3.6f));
 F low=expf(-y*5);c=c+sunC*(powf(cl(mu),6)*.05f*low+powf(cl(mu),40)*.10f+powf(cl(mu),400)*.35f);
 if(cam&&mu>cosf(.030f))c=c+sunC*6*ss(cosf(.030f),cosf(.024f),mu);
 if(cam&&starsK>0&&d.y>0){F az=atan2f(d.x,d.z)*150,el=asinf(cl(d.y))*150;int i=floorf(az),j=floorf(el);if(hsh(i+900,j)>.988f){F r=max(fabsf(az-i-.5f),fabsf(el-j-.5f));if(r<.18f+.2f*hsh(i,j+77))c=c+V(.75f,.85f,1)*starsK*hsh(i+5,j+3)*ss(0,.3f,d.y);}}
 if(cloud>0&&d.y>.015f){F k=1/(d.y+.09f);F x=d.x*k*1.5f,z=d.z*k*1.5f;F n=fbm(x+3.7f,z*1.25f+1.3f);F th=.60f-cloud*.18f;F de=ss(th,th+.20f,n);F n2=fbm(x+3.7f+sunD.x*.22f,z*1.25f+1.3f+sunD.z*.22f);F lit=cl(.62f+(n-n2)*3.2f);
  V cc=mix(mix(skyT,skyH,.55f)*.75f,skyH*.55f+sunC*(.20f+.35f*powf(cl(mu),8)),lit);c=mix(c,cc,de*.88f*ss(.015f,.16f,d.y));}
 if(hills&&d.y<.35f){F az=atan2f(d.x,d.z);for(int L=2;L>=0;L--){F st=(L==0?90:L==1?150:230);F q0=floorf(az*st)/st;F hh=(.02f+.10f*fbm(cosf(q0)*(2.2f+L)+10*L+40,sinf(q0)*(2.2f+L)+7*L+40,4)*(1+.35f*L)-.012f*(2-L))*hillK;hh=floorf(hh*st)/st;if(d.y<hh){F hz=.52f+.17f*L;c=mix(hillC,mix(skyH,fogC,.5f),hz)+sunC*.03f*powf(cl(mu),4);}}}
 return c;}
static V fogAt(V d){F mu=cl(dot(d,sunD));return fogC+sunC*(.05f*powf(mu,4)+.12f*powf(mu,24));}
static V tang(V n,F a,F b){F r=sqrtf(a),ph=6.2831853f*b;V t=fabsf(n.x)>.5f?norm(cross(n,V(0,1,0))):norm(cross(n,V(1,0,0)));V s=cross(n,t);return norm(t*(r*cosf(ph))+s*(r*sinf(ph))+n*sqrtf(max(0.f,1-a)));}
static F sunVis(V p,Rng&r){V d=norm(sunD+V(r.f()-.5f,r.f()-.5f,r.f()-.5f)*sunSize*2);H h;return hit(p,d,300,h,1,true,true)?0:1;}
static V waves(V p){F e=.03f;auto w=[&](F x,F z){return .5f*vn(x*1.1f+z*.35f,z*1.7f)+.3f*vn(x*2.7f+40,z*3.3f)+.12f*vn(x*6+9,z*7);};F a=w(p.x,p.z);return norm(V(-(w(p.x+e,p.z)-a)/e*.085f,1,-(w(p.x,p.z+e)-a)/e*.085f));}
struct G{V alb,n;F z;bool hole;};
static V trace(V o,V d,Rng&r,G*g){V L(0),W(1);bool cam=true;F spec=1;
 for(int b=0;b<5;b++){H h;bool ok=hit(o,d,400,h,b==0||cam?0:1,false,false);F t=ok?h.t:1e9f;
  // endless water where the piece of world ends
  bool sea=false;if(waterY>-1e8&&d.y<-1e-4f){F tw=(waterY-o.y)/d.y;V wp=o+d*tw;if(tw>1e-3f&&tw<t-1e-2f&&!ok&&tw<900){sea=true;t=tw;}}
  F tf=min(t,260.f);
  // haze, with the sun shining through it (this makes the shafts)
  F av=(o.y+d.y*min(tf,40.f)*.5f-groundY);F den=fogDen*(1+mist*expf(-max(av,0.f)*.30f));F tr=expf(-max(0.f,tf-3)*den);
  if(ok||sea){if(b<2||cam){V f=fogAt(d);if(shaft>0&&cam){F s=-logf(1-r.f()*(1-expf(-min(tf,90.f)*.02f)))/.02f;V p=o+d*min(s,tf*.999f);F vis=sunVis(p,r);F mu=dot(d,sunD);F ph=.35f+1.4f*powf(cl(mu*.5f+.5f),5);f=f*(1-.40f*shaft)+(f*.35f+sunC*.16f*ph)*(vis*shaft);}L=L+W*f*(1-tr);}W=W*tr;}
  if(!ok&&!sea){if(d.y<-.02f&&b>0){L=L+W*skyH*.25f;}else{if(g&&b==0){g->hole=d.y<-.005f;g->z=1e4f;g->alb=V(1);g->n=V(0);}V e=sky(d.y<0?norm(V(d.x,.001f,d.z)):d,cam);if(d.y<0)e=mix(e,fogAt(d),.6f);if(cam&&shaft>0&&d.y<.3f){}L=L+W*e;}break;}
  V p=o+d*t;
  if(sea||q[h.i].water){Q*k=sea?0:&q[h.i];V n=(sea||fabsf(k->n.y)>.7f)?waves(p):k->n;if(dot(n,d)>0)n=n*-1;F c0=cl(-dot(n,d));F fr=.02f+.98f*powf(1-c0,5);if(g&&b==0){g->alb=V(1);g->n=n;g->z=t;g->hole=false;}
   if(cam&&b<3){V hf=norm(sunD-d);F s=powf(cl(dot(hf,n)),700)*14;if(s>.01f){L=L+W*sunC*s*fr*4*sunVis(p+n*1e-3f,r);}}
   if(r.f()<fr||fr>.9f){d=norm(d-n*(2*dot(n,d)));if(d.y<.002f&&fabsf(n.y)>.5f)d=norm(V(d.x,.004f,d.z));o=p+n*2e-3f;continue;}
   V deep=V(.012f,.085f,.115f)*(skyH.y+skyT.y+dot(sunC,V(.33f))*.35f)*1.1f;if(sea){L=L+W*deep;break;}
   V rd=norm(d+n*-.25f);H h2;bool ok2=hit(p+rd*2e-3f,rd,60,h2,1,false,true);F wt=ok2?h2.t:60;V ab(expf(-wt*.55f),expf(-wt*.17f),expf(-wt*.13f));L=L+W*deep*(V(1)-ab);W=W*ab;if(!ok2)break;h=h2;o=p;d=rd;p=p+rd*(h2.t+2e-3f);}
  Q&k=q[h.i];V alb;F al;texel(k,h.a,h.b,alb,al);V n=dot(k.n,d)>0?k.n*-1:k.n;if(g&&b==0&&g->z==0){g->alb=alb;g->n=n;g->z=t;g->hole=false;}
  if(T[k.t].kind&8){F c0=cl(-dot(n,d));F fr=.04f+.96f*powf(1-c0,5);if(r.f()<fr){d=norm(d-n*(2*dot(n,d)));o=p+n*2e-3f;continue;}}
  if(k.emit>=10)L=L+W*alb*V(1.5f,1.05f,.6f)*(cam?2.6f:4.5f)*lampK*powf(max(alb.x,alb.y),.6f);
  // the lamps of the world, from the light level the game had stored here
  if(k.blk>0)L=L+W*alb*V(1.f,.50f,.18f)*powf(k.blk/15.f,2.6f)*1.25f*lampK;
  V np=p+n*2e-3f;bool soft=k.thin||k.leaf;F nd=dot(n,sunD);F di=soft?(.45f+.35f*fabsf(nd)):max(0.f,nd);
  if(di>0){V sp=(nd>=0?p+n*2e-3f:p-n*2e-3f);if(k.leaf&&nd<0){di*=.55f;}if(k.thin||k.leaf||nd>0)L=L+W*alb*sunC*(di*sunVis(sp,r));}
  W=W*alb;if(b>=1){F pc=max(W.x,max(W.y,W.z));if(r.f()>pc)break;W=W*(1/pc);}
  V nn=k.thin?V(0,1,0):n;d=tang(nn,r.f(),r.f());o=np;cam=false;}
 return L;}
static V aces(V c){auto f=[](F x){x=max(0.f,x);return cl((x*(2.51f*x+.03f))/(x*(2.43f*x+.59f)+.14f));};return V(f(c.x),f(c.y),f(c.z));}
static void load(const char*fn){FILE*f=fopen(fn,"rb");int n;fread(&n,4,1,f);T.resize(n);for(auto&t:T){fread(&t.w,4,3,f);t.p.resize(t.w*t.h*4);fread(t.p.data(),1,t.p.size(),f);V s;F c=0;for(int i=0;i<t.w*t.h;i++)if(t.p[i*4+3]>40){s=s+V(powf(t.p[i*4]/255.f,2.2f),powf(t.p[i*4+1]/255.f,2.2f),powf(t.p[i*4+2]/255.f,2.2f));c++;}t.avg=c?s*(1/c):V(0);}
 fread(&n,4,1,f);static const V NO[6]={V(0,-1,0),V(0,1,0),V(0,0,-1),V(0,0,1),V(-1,0,0),V(1,0,0)};
 for(int i=0;i<n;i++){Q a;F v[9],m[3];fread(&a.t,4,1,f);fread(v,4,9,f);fread(a.a,4,4,f);fread(&a.tint,4,6,f);fread(m,4,3,f);a.p=V(v[0],v[1],v[2]);a.u=V(v[3],v[4],v[5]);a.v=V(v[6],v[7],v[8]);if(len(a.u)<1e-5f||len(a.v)<1e-5f)continue;
  V g=cross(a.u,a.v);if(len(g)<1e-7f)continue;g=norm(g);V w=(a.fl&16)?V(m[0],m[1],m[2]):NO[a.face];if(dot(g,w)<0)g=g*-1;a.n=g;a.thin=a.fl&1;a.water=(a.fl&2)||(T[a.t].kind&1);a.leaf=(a.fl&64);a.uu=1/dot(a.u,a.u);a.vv=1/dot(a.v,a.v);
  auto L=[](int c){return powf(c/255.f,2.2f);};a.tc=V(L(a.tint>>16&255),L(a.tint>>8&255),L(a.tint&255));q.push_back(a);}
 fclose(f);ix.resize(q.size());for(size_t i=0;i<ix.size();i++)ix[i]=i;build(0,q.size());}
struct Cam{V o,f,r,u;F t;};static Cam mk(V o,V look,F fov){Cam c;c.o=o;c.f=norm(look-o);c.r=norm(cross(c.f,V(0,1,0)));c.u=cross(c.r,c.f);c.t=tanf(fov*.0087266f);return c;}
int main(int ac,char**av){map<string,string>A;for(int i=2;i<ac;i++){string s=av[i];auto e=s.find('=');A[s.substr(0,e)]=e==string::npos?"1":s.substr(e+1);}auto num=[&](const char*k,F d){return A.count(k)?(F)atof(A[k].c_str()):d;};auto col=[&](const char*k,const char*d){return hexv(A.count(k)?A[k].c_str():d);};
 load(av[1]);{map<int,int>c;for(auto&k:q)if(k.water&&k.n.y>.7f)c[int(roundf(k.p.y*1000))]++;int b=0;for(auto&x:c)if(x.second>b&&x.second>600){b=x.second;waterY=x.first/1000.f;}}
 if(A.count("sea"))waterY=num("sea",-1e9);
 if(A.count("find")){ // where can the player stand, and the camera in front, with nothing missing in view?
  F fov=num("fov",42),asp=16/9.f;struct R{F s;V p;F yaw,dist,h,hole,sk,st,dp;};vector<R>out;vector<V>g;for(auto&k:q)if(k.n.y>.9f&&!k.water&&!k.leaf&&!k.thin&&!(T[k.t].kind&2)&&fabsf(len(k.u)-1)<.01f&&fabsf(len(k.v)-1)<.01f){V m=k.p+(k.u+k.v)*.5f;if(fabsf(m.x)<num("reach",48)&&fabsf(m.z)<num("reach",48))g.push_back(m);}{uint32_t s=77;for(size_t i=g.size();i>1;i--){s=s*1664525u+1013904223u;swap(g[i-1],g[(s>>4)%i]);}}
  #pragma omp parallel for schedule(dynamic,8)
  for(size_t i=0;i<min(g.size(),(size_t)num("tries",2600));i++){V p=g[i];H h;bool bad=false;for(int k=0;k<9&&!bad;k++){V s=p+V((k%3-1)*.4f,.05f,(k/3-1)*.4f);if(hit(s,V(0,1,0),2.6f,h,1,true,true))bad=true;V s2=p+V((k%3-1)*.35f,.3f,(k/3-1)*.35f);if(!hit(s2,V(0,-1,0),.5f,h,1,true,true))bad=true;}if(bad)continue;
   for(int a=0;a<12;a++){F yaw=a*30*.0174533f;for(F ch:{1.45f}){F D=num("d",5.4f);V dir(sinf(yaw),0,cosf(yaw));V rt=norm(cross(dir*-1,V(0,1,0)));V o=p+dir*D-rt*num("side",.55f)+V(0,ch,0);V lk=o-dir*10+V(0,num("tilt",.1f)*10,0);
     if(hit(o,V(0,-1,0),.5f,h,1,true,false)||hit(o,norm(V(0,1,0)),.8f,h,1,true,false)||!hit(o,V(0,-1,0),6,h,0,true,false))continue;V to=p+V(0,1,0)-o;if(hit(o,norm(to),len(to)-.5f,h,1,true,false))continue;bool cr=false;for(int z=0;z<8;z++){F zz=z*.785f;if(hit(o,V(cosf(zz),0,sinf(zz)),.45f,h,1,true,false))cr=true;}if(cr)continue;
     Cam c=mk(o,lk,fov);int W=36,HH=20,ho=0,sk=0,st=0,nr=0;F dp=0;for(int y=0;y<HH;y++)for(int x=0;x<W;x++){F X=(2*(x+.5f)/W-1)*asp*c.t,Y=(1-2*(y+.5f)/HH)*c.t;V d=norm(c.f+c.r*X+c.u*Y);if(!hit(o,d,400,h,0,false,false)){if(d.y<-.03f&&waterY<-1e8)ho++;else if(d.y<-.03f&&waterY>-1e8&&(waterY-o.y)/d.y<45)ho++;else sk++;
        }else{if(h.t<3)nr++;if(T[q[h.i].t].kind&2)st++;dp+=logf(1+h.t);}}
     F n=W*HH;R r;r.p=p;r.yaw=a*30;r.dist=D;r.h=ch;r.hole=ho/n;r.sk=sk/n;r.st=st/n;r.dp=dp/max(1.f,n-sk-ho);r.s=-r.hole*14-fabsf(r.sk-.36f)*1.6f+min(r.st,.22f)*3+r.dp*.35f-nr/n*2.f;if(r.hole<.05f)
     #pragma omp critical
     out.push_back(r);}}}
  sort(out.begin(),out.end(),[](const R&a,const R&b){return a.s>b.s;});vector<R>pk;for(auto&r:out){bool c=false;for(auto&k:pk)if(len(k.p-r.p)<6&&fabsf(remainderf(k.yaw-r.yaw,360))<46)c=true;if(c)continue;pk.push_back(r);printf("px=%.1f py=%.2f pz=%.1f yaw=%g ch=%g  # score %.2f holes %.3f sky %.2f built %.2f depth %.2f\n",r.p.x,r.p.y,r.p.z,r.yaw,r.h,r.s,r.hole,r.sk,r.st,r.dp);if(pk.size()>=(size_t)num("find",8))break;}fprintf(stderr,"%zu spots, %zu views, water %.2f\n",g.size(),out.size(),waterY);return 0;}
 sunC=col("sun","ffd2a0")*num("sunk",4.5f);skyT=col("skytop","3f86ea")*num("skyk",.9f);skyH=col("skylow","c6defa")*num("skyk",.9f);fogC=col("fog","c6defa")*num("fogk",.75f);hillC=col("hill","4a6a58")*.5f;fogDen=num("fogd",.012f);sunSize=num("sunsize",.018f);shaft=num("shaft",1);expo=num("expo",1);cloud=num("cloud",.5f);lampK=num("lamp",1);hillK=num("hillk",1);mist=num("mist",.6f);starsK=num("stars",0);seed=num("seed",1);
 F yaw=num("yaw",0)*.0174533f;V p(num("px",0),num("py",0),num("pz",0));groundY=p.y;F D=num("d",5.4f),fov=num("fov",42);V dir(sinf(yaw),0,cosf(yaw)),rt=norm(cross(dir*-1,V(0,1,0)));V o=p+dir*D-rt*num("side",.55f)+V(0,num("ch",1.5f),0);Cam c=mk(o,o-dir*10+V(0,num("tilt",.1f)*10,0),fov);
 {F sa=yaw+3.14159f+num("sunyaw",50)*-.0174533f,se=num("sunel",22)*.0174533f;sunD=V(sinf(sa)*cosf(se),sinf(se),cosf(sa)*cosf(se));}
 if(num("me",1)>0){Tex g;g.w=g.h=1;g.kind=0;g.p={150,150,160,255};g.avg=V(.3f);T.push_back(g);V ax=norm(rt+dir*.25f),az=norm(cross(ax,V(0,1,0)));
  auto box=[&](F x0,F x1,F y0,F y1,F z0,F z1){V o0=p+ax*x0+V(0,y0,0)+az*z0,X=ax*(x1-x0),Y(0,y1-y0,0),Z=az*(z1-z0);V s[6][3]={{o0,X,Y},{o0+Z,X,Y},{o0,Z,Y},{o0+X,Z,Y},{o0,X,Z},{o0+Y,X,Z}};for(auto&f:s){Q a;memset(&a,0,sizeof a);a.p=f[0];a.u=f[1];a.v=f[2];a.n=norm(cross(a.u,a.v));a.t=T.size()-1;a.a[2]=a.a[3]=16;a.uu=1/dot(a.u,a.u);a.vv=1/dot(a.v,a.v);a.tc=V(1);a.ghost=true;q.push_back(a);}};
  {vector<Q>kq;V cc=p+dir*D-rt*num("side",.55f);for(auto&k:q){V m=k.p+(k.u+k.v)*.5f;V a=m-p;a.y=0;V b=m-cc;b.y=0;V ln=cc-p;ln.y=0;F s=cl(dot(a,ln)/dot(ln,ln));V e=a-ln*s;if(k.thin&&fabsf(m.y-p.y)<2.2f&&(len(a)<1.1f||len(b)<1.8f||len(e)<.75f))continue;kq.push_back(k);}q.swap(kq);}
  box(-.23f,.23f,.02f,.7f,-.115f,.115f);box(-.46f,.46f,.72f,1.4f,-.115f,.115f);box(-.24f,.24f,1.4f,1.88f,-.24f,.24f);B.clear();ix.resize(q.size());for(size_t i=0;i<ix.size();i++)ix[i]=i;build(0,q.size());}
 int W=num("w",640),HH=num("h",360),spp=num("spp",16);F asp=F(W)/HH;vector<V>im(W*HH),al(W*HH),no(W*HH);vector<F>zz(W*HH),va(W*HH);long holes=0;
 #pragma omp parallel for schedule(dynamic,4) reduction(+:holes)
 for(int y=0;y<HH;y++)for(int x=0;x<W;x++){Rng r{(uint64_t)(y*W+x+1)*0x9E3779B97F4A7C15ull^0x1234567};for(int k=0;k<5;k++)r.f();V s,A2,N2;F z=0,m2=0;int ho=0;int sq=sqrtf(spp);for(int k=0;k<spp;k++){F jx=k<sq*sq?(k%sq+r.f())/sq:r.f(),jy=k<sq*sq?(k/sq+r.f())/sq:r.f();V d=norm(c.f+c.r*((2*(x+jx)/W-1)*asp*c.t)+c.u*((1-2*(y+jy)/HH)*c.t));G g;g.z=0;g.hole=false;V l=trace(o,d,r,&g);F mx=max(l.x,max(l.y,l.z));F cap=12;if(mx>cap)l=l*(cap/mx);s=s+l;F lu=(l.x+l.y+l.z)/3;m2+=lu*lu;A2=A2+g.alb;N2=N2+g.n;z+=min(g.z,2000.f);ho+=g.hole;}
  F iv=1.f/spp;im[y*W+x]=s*iv;al[y*W+x]=A2*iv;no[y*W+x]=N2*iv;zz[y*W+x]=z*iv;F mu=(s.x+s.y+s.z)*iv/3;va[y*W+x]=max(0.f,m2*iv-mu*mu)*iv;if(ho*2>spp)holes++;}
 // Denoise: light without the texture, smoothed only along the same surface
 if(num("dn",1)>0){vector<V>L(W*HH),M(W*HH);for(int i=0;i<W*HH;i++){V a=al[i]+V(.02f);L[i]=V(im[i].x/a.x,im[i].y/a.y,im[i].z/a.z);F am=(a.x+a.y+a.z)/3;va[i]/=am*am;}vector<F>vb(W*HH);
  for(int st=1;st<=(W>1500?8:4);st*=2){
   #pragma omp parallel for schedule(dynamic,8)
   for(int y=0;y<HH;y++)for(int x=0;x<W;x++){int i=y*W+x;V s;F ws=0,vs=0;F li=(L[i].x+L[i].y+L[i].z)/3;F vv=0,vw=0;for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){int X=x+a,Y=y+b;if(X<0||Y<0||X>=W||Y>=HH)continue;vv+=va[Y*W+X];vw++;}F sd=2.2f*sqrtf(vv/vw)+.004f;
     for(int b=-2;b<=2;b++)for(int a=-2;a<=2;a++){int X=x+a*st,Y=y+b*st;if(X<0||Y<0||X>=W||Y>=HH)continue;int j=Y*W+X;static const F K[3]={.375f,.25f,.0625f};F w=K[abs(a)]*K[abs(b)];F nd=len(no[i]-no[j]);w*=expf(-nd*nd*14);w*=expf(-fabsf(zz[i]-zz[j])/(zz[i]*.035f*st+.02f)*(fabsf(no[i].y)>.8f?.35f:1));F lj=(L[j].x+L[j].y+L[j].z)/3;w*=expf(-fabsf(li-lj)/sd);s=s+L[j]*w;ws+=w;vs+=w*w*va[j];}
     M[i]=s*(1/ws);vb[i]=vs/(ws*ws);}
   L.swap(M);va.swap(vb);}
  for(int i=0;i<W*HH;i++)im[i]=L[i]*(al[i]+V(.02f));}
 // Bloom
 {vector<V>b(W*HH),t(W*HH);for(int i=0;i<W*HH;i++){V v=im[i]*expo;F m=max(v.x,max(v.y,v.z));b[i]=v*(ss(.9f,2.4f,m));}for(int ps=0;ps<3;ps++){int R=max(1,int(W*(ps==0?.004f:ps==1?.012f:.03f)));vector<V>c1=b;for(int it=0;it<2;it++){
   #pragma omp parallel for
   for(int y=0;y<HH;y++){V s;for(int x=-R;x<=R;x++)s=s+c1[y*W+min(W-1,max(0,x))];for(int x=0;x<W;x++){t[y*W+x]=s*(1.f/(2*R+1));s=s+c1[y*W+min(W-1,x+R+1)]-c1[y*W+max(0,x-R)];}}
   #pragma omp parallel for
   for(int x=0;x<W;x++){V s;for(int y=-R;y<=R;y++)s=s+t[min(HH-1,max(0,y))*W+x];for(int y=0;y<HH;y++){c1[y*W+x]=s*(1.f/(2*R+1));s=s+t[min(HH-1,y+R+1)*W+x]-t[max(0,y-R)*W+x];}}}
   F k=ps==0?.10f:ps==1?.09f:.09f;for(int i=0;i<W*HH;i++)im[i]=im[i]+c1[i]*(k/expo);}}
 FILE*f=fopen(A["out"].c_str(),"wb");fprintf(f,"P6 %d %d 255\n",W,HH);F sat=num("sat",1.12f);for(int i=0;i<W*HH;i++){int x=i%W,y=i/W;V v=im[i]*expo;v=aces(v*.8f);F l=dot(v,V(.21f,.72f,.07f));v=mix(V(l),v,sat);F dx=(x-W*.5f)/W,dy=(y-HH*.5f)/HH;v=v*(1-.35f*(dx*dx+dy*dy));uint8_t o3[3];F vv[3]={v.x,v.y,v.z};uint32_t hh=i*2654435761u;for(int k=0;k<3;k++){hh=hh*1664525u+1013904223u;o3[k]=(uint8_t)cl(powf(cl(vv[k]),1/2.2f)*255+(hh>>8&0xffff)/65536.f,0,255);}fwrite(o3,1,3,f);}fclose(f);
 // where the player's feet and head are in the picture (fractions)
 auto pr=[&](V w){V d=w-o;F z=dot(d,c.f);return V(.5f+dot(d,c.r)/z/c.t/asp*.5f,.5f-dot(d,c.u)/z/c.t*.5f,z);};V a=pr(p),b=pr(p+V(0,1.875f,0));printf("feet %.4f %.4f head %.4f %.4f holes %.4f sunyaw\n",a.x,a.y,b.x,b.y,holes/F(W*HH));}
