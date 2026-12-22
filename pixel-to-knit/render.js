// WebGL2 yarn renderer. Every stitch is a real tube of yarn that loops through 3D space.
// While you move, one fast frame is drawn. When you stop, hundreds of light directions are averaged,
// which gives soft shadows and dark creases like a photo.
window.Knit = (() => {
  // ---------- small maths ----------
  const V = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  };
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const look = (e, t, up) => { const z = V.norm(V.sub(e, t)), x = V.norm(V.cross(up, z)), y = V.cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]); };
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  const rnd = s => { const x = Math.sin(s * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

  // ---------- stitch shapes: centre lines of the yarn, in units of one stitch ----------
  function catmull(P, n) {
    const out = [], m = P.length - 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n * m, k = Math.min(m - 1, Math.floor(t)), u = t - k, a = P[Math.max(0, k - 1)], b = P[k], c = P[k + 1], d = P[Math.min(m, k + 2)];
      out.push(b.map((_, j) => .5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u)));
    }
    return out;
  }
  // Each point is [x, y, z, radius].
  // Every stitch also gets a flat strand behind it, the hidden back of the fabric, so no table shows through.
  const back = (H, r) => Object.assign([[-.56, 0, -.05 - r, r], [0, 0, -.05 - r, r], [.56, 0, -.05 - r, r]].map(q => [q[0], q[1] * H, q[2], q[3]]), { seg: 4, plain: true });
  const shapes = {
    // Stockinette: one loop. The legs come forward as a V; head and feet hide behind the next row.
    knit: H => {
      const p = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24 * 2 * Math.PI, c = Math.cos(t);
        p.push([i / 24 - .5 + .2 * Math.sin(2 * t), -.88 * H * c, -.17 * Math.cos(2 * t) + .09 * c, .232 * (1 - .3 * c ** 6)]);
      }
      return [p, back(H, .44)];
    },
    // Single crochet, right side: two plump posts under a slanted loop.
    scA: H => [
      [[-.34, .62, -.2, .16], [-.34, .42, .02, .2], [-.29, .14, .15, .245], [-.23, -.2, .17, .25], [-.15, -.5, .06, .21], [0, -.64, -.14, .15],
      [.16, -.5, .06, .21], [.25, -.2, .17, .25], [.3, .14, .15, .245], [.34, .42, .02, .2], [.34, .62, -.2, .16]].map(q => [q[0], q[1] * H, q[2], q[3]]),
      [[-.64, .16, -.16, .15], [-.44, .36, .08, .19], [-.12, .45, .24, .21], [.2, .35, .25, .21], [.46, .2, .08, .19], [.62, .12, -.16, .15]].map(q => [q[0], q[1] * H, q[2], q[3]]), back(H, .46)
    ],
    // Single crochet, wrong side (every other row): a round bump over a crossing strand.
    scB: H => [
      [[-.56, -.42, -.18, .15], [-.36, -.3, .06, .2], [-.13, -.08, .2, .25], [.12, .16, .22, .25], [.32, .38, .08, .2], [.46, .52, -.16, .15]].map(q => [q[0], q[1] * H, q[2], q[3]]),
      [[-.6, .1, -.18, .15], [-.45, .26, .04, .2], [-.24, .36, .13, .22], [0, .42, .15, .2], [.24, .46, .06, .18], [.5, .4, -.18, .14]].map(q => [q[0], q[1] * H, q[2], q[3]]),
      [[-.14, -.66, -.16, .15], [.04, -.46, .06, .21], [.27, -.26, .16, .24], [.48, -.06, .07, .21], [.62, .1, -.16, .15]].map(q => [q[0], q[1] * H, q[2], q[3]]), back(H, .46)
    ],
    // Edge finish: a chain lying along the border.
    edge: () => {
      const p = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24 * 2 * Math.PI, c = Math.cos(t);
        p.push([.21 * Math.sin(t) * (1 + .15 * c), -.82 * c * .78, .05 + .12 * -Math.cos(2 * t) + .08 * c, .21 * (1 - .28 * c ** 6)]);
      }
      return [p];
    }
  };

  // Sweep a tube along the lines. Bakes centre, normal, tangent, radius, arc length and angle per vertex.
  function tube(lines, segs, rad) {
    const v = [], ix = [], frames = [];
    lines.forEach((L, li) => {
      const seg = L.seg || segs, P = catmull(L, seg), base = v.length / 12, fr = [];
      let n = null, s = li * 1.7;
      for (let i = 0; i <= seg; i++) {
        const c = P[i], T = V.norm(V.sub(P[Math.min(seg, i + 1)], P[Math.max(0, i - 1)]));
        if (!n) n = Math.abs(T[2]) > .9 ? [1, 0, 0] : [0, 0, 1];
        n = V.norm(V.sub(n, V.mul(T, V.dot(n, T))));
        const b = V.cross(T, n);
        if (i) s += Math.hypot(c[0] - P[i - 1][0], c[1] - P[i - 1][1], c[2] - P[i - 1][2]);
        fr.push({ c, T, n, b });
        for (let j = 0; j <= rad; j++) {
          const a = j / rad * 2 * Math.PI, N = V.add(V.mul(n, Math.cos(a)), V.mul(b, Math.sin(a)));
          v.push(c[0], c[1], c[2], ...N, ...T, c[3], s, a);
          if (i < seg && j < rad) { const q = base + i * (rad + 1) + j; ix.push(q, q + 1, q + rad + 1, q + 1, q + rad + 2, q + rad + 1); }
        }
      }
      if (!L.plain) frames.push(fr);
    });
    return { v: new Float32Array(v), ix: new Uint32Array(ix), frames };
  }
  // Loose fibres: thin curved ribbons growing from the yarn surface.
  function fuzz(frames, count, seg = 5) {
    const v = [], ix = [];
    for (let f = 0; f < count; f++) {
      const L = frames[f % frames.length], q = L[Math.floor(L.length * (.08 + .84 * rnd(f + .3)))], a = rnd(f * 3.1) * 2 * Math.PI;
      const N = V.add(V.mul(q.n, Math.cos(a)), V.mul(q.b, Math.sin(a)));
      const C = V.cross(q.T, N), al = (rnd(f * 5.7) - .5) * 2.6, ci = (rnd(f * 7.9) - .5) * 2.4, len = .09 + .32 * rnd(f * 2.3) ** 3, cu = (rnd(f * 9.1) - .5) * 1.6;
      const at = u => V.add(V.mul(N, len * (.75 * u - .42 * u * u)), V.add(V.mul(q.T, len * (al * u + cu * u * u) * .6), V.mul(C, len * (ci * u - cu * u * u) * .6)));
      const base = v.length / 15;
      for (let i = 0; i <= seg; i++) {
        const u = i / seg, o = at(u), t = V.norm(V.sub(at(u + .02), at(u - .02)));
        for (const s of [-1, 1]) v.push(q.c[0], q.c[1], q.c[2], ...N, q.c[3] * .93, ...o, ...t, s * (1 - .7 * u), f);
        if (i < seg) { const p = base + i * 2; ix.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
      }
    }
    return { v: new Float32Array(v), ix: new Uint32Array(ix) };
  }

  // Brushed-out hairs: only the root and an id are stored; the shader shapes each hair from the brushing layer.
  const HS = 7;
  function hairs(frames, count) {
    const v = [], ix = [];
    for (let f = 0; f < count; f++) {
      const L = frames[f % frames.length]; let q, N, t = 0;
      do { q = L[Math.floor(L.length * (.08 + .84 * rnd(f * 1.9 + t * 17.3)))]; const a = rnd(f * 4.3 + t * 5.1) * 2 * Math.PI; N = V.add(V.mul(q.n, Math.cos(a)), V.mul(q.b, Math.sin(a))); } while ((N[2] < .25 || q.c[2] < -.1) && ++t < 40);
      const base = v.length / 10;
      for (let i = 0; i <= HS; i++) { for (const s of [-1, 1]) v.push(...q.c.slice(0, 3), ...N, q.c[3] * .9, i / HS, s, f); if (i < HS) { const p = base + i * 2; ix.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); } }
    }
    return { v: new Float32Array(v), ix: new Uint32Array(ix) };
  }

  // ---------- shaders ----------
  const common = `#version 300 es
precision highp float; precision highp int;
uniform mat4 uVP, uS0, uS1; uniform vec3 uEye; uniform float uThick, uHand, uAmp, uTexel;
vec3 warp(vec3 p){ float h=uHand;
  p.z += h*(.55*sin(p.x*.13+1.3)*sin(p.y*.11+.4)+.28*sin(p.x*.31+p.y*.17+2.)+.16*sin(p.y*.43-p.x*.12));
  p.x += h*(.32*sin(p.y*.21+.7)+.12*sin(p.y*.62+p.x*.1)); p.y += h*(.3*sin(p.x*.19+2.1)+.12*sin(p.x*.57)); return p; }
vec2 slope(vec3 p){ float h=uHand; return h*vec2(.55*.13*cos(p.x*.13+1.3)*sin(p.y*.11+.4)+.28*.31*cos(p.x*.31+p.y*.17+2.)-.16*.12*cos(p.y*.43-p.x*.12),
  .55*.11*sin(p.x*.13+1.3)*cos(p.y*.11+.4)+.28*.17*cos(p.x*.31+p.y*.17+2.)+.16*.43*cos(p.y*.43-p.x*.12)); }
float h1(float n){return fract(sin(n*91.345)*47453.5453);}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
`;
  const inst = `layout(location=8) in vec4 iP; layout(location=9) in vec4 iQ; layout(location=10) in vec3 iC;
float ang(){return iP.w+(h1(iQ.z+.5)-.5)*.16*uHand;}
vec3 place(vec3 c){ float s=1.+(h1(iQ.z+7.1)-.5)*.1*uHand; vec3 p=vec3(rot(c.xy*iQ.xy*s,ang()),c.z);
  p.xy+=(vec2(h1(iQ.z+1.),h1(iQ.z+2.))-.5)*.1*uHand; p.z+=(h1(iQ.z+3.)-.5)*.09*uHand; return p; }
`;
  const yarnVS = common + inst + `
layout(location=0) in vec3 aC; layout(location=1) in vec3 aN; layout(location=2) in vec3 aT; layout(location=3) in vec3 aR;
uniform float uTwist; uniform bool uDepth;
out vec3 vP,vN,vT,vC; out vec4 vS0,vS1; out vec4 vY;
void main(){
  float a=ang(), r=aR.x*uThick*(1.+(h1(iQ.z+4.)-.5)*.12*uHand), ph=1.5*(aR.z+uTwist*aR.y)+h1(iQ.z+9.)*3.;
  float ply=abs(sin(ph));
  vec3 p=place(aC)+vec3(rot(aN.xy,a),aN.z)*r*(1.-uAmp*.16*(1.-ply)*(1.-ply));
  p+=vec3(iP.xy,iP.z); vec2 g=slope(p); p=warp(p);
  vN=vec3(rot(aN.xy,a),aN.z); vN.xy-=g*vN.z; vN=normalize(vN);
  vT=vec3(rot(aT.xy,a),aT.z); vP=p; vC=iC*(1.+(h1(iQ.z+5.)-.5)*.12*uHand);
  vY=vec4(ph,aR.y+h1(iQ.z+6.)*37.,r,aC.z+aN.z*r);
  vS0=uS0*vec4(p+vN*uTexel*1.6,1.); vS1=uS1*vec4(p+vN*uTexel*1.6,1.);
  gl_Position=uVP*vec4(p,1.);
}`;
  const light = `
precision highp sampler2DShadow;
uniform sampler2DShadow uM0,uM1; uniform vec3 uL0,uL1,uE0,uE1; uniform bool uFast; uniform float uKeep;
float sh(sampler2DShadow m, vec4 s, float r){ vec3 q=s.xyz*.5+.5; if(any(lessThan(q.xy,vec2(0)))||any(greaterThan(q.xy,vec2(1)))||q.z>1.) return 1.;
  float d=1./float(textureSize(m,0).x), t=0.; if(!uFast) return texture(m,q);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++) t+=texture(m,vec3(q.xy+vec2(i,j)*d*r,q.z)); return t/9.; }
`;
  const yarnFS = common + light + `
in vec3 vP,vN,vT,vC; in vec4 vS0,vS1; in vec4 vY; uniform float uTwist; out vec4 o;
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=h1(i.x+i.y*57.),b=h1(i.x+1.+i.y*57.),c=h1(i.x+i.y*57.+57.),d=h1(i.x+i.y*57.+58.); return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
void main(){
  vec3 N=normalize(vN),T=normalize(vT-N*dot(vT,N)),C=cross(T,N),W=normalize(uEye-vP);
  float ph=vY.x, sn=sin(ph), cs=cos(ph), ply=abs(sn), px=fwidth(ph), fine=clamp(1.2-px*4.,0.,1.), mid=clamp(1.3-px*.9,0.,1.);
  // plies: rounded strands with a groove between them, twisted along the yarn
  float dh=sign(sn)*cs*(1.-.6*ply)*uAmp*mid;
  // fibres: fine streaks that follow the twist
  float k=ph*9.+n2(vec2(ph*2.,vY.y*3.))*3., f0=n2(vec2(k,vY.y*4.))*.6+n2(vec2(k*2.3,vY.y*7.))*.4, f1=n2(vec2(k+.35,vY.y*4.))*.6+n2(vec2(k*2.3+.8,vY.y*7.))*.4, df=(f1-f0)*fine;
  float g=dh*.8+df*2.4; N=normalize(N+(C*g+T*g*uTwist*vY.z*.8));
  float groove=mix(1.,smoothstep(-.15,.55,ply),.55*uAmp*mid), deep=smoothstep(-.3,.34,vY.w);
  vec3 alb=vC*mix(1.,.62+.76*f0,fine*.85)*groove;
  float nv=clamp(dot(N,W),0.,1.), rim=pow(1.-nv,3.);
  vec3 soft=alb+rim*(.05+.35*sqrt(vC)), c;
  float s0=sh(uM0,vS0,1.6), s1=uFast?1.:sh(uM1,vS1,1.);
  float w=.22, d0=max(0.,(dot(N,uL0)+w)/(1.+w)), d1=max(0.,(dot(N,uL1)+w)/(1.+w));
  if(uFast){ c=soft*(uE0*d0*s0+uE1*(.55+.45*N.z)*mix(.12,.9,deep)); }
  else c=soft*(uE0*d0*s0+uE1*d1*s1);
  // light bouncing between neighbouring strands keeps creases coloured, not black
  c+=alb*sqrt(vC)*uKeep*(.35+.65*deep);
  o=vec4(c,1.);
}`;
  const fuzzVS = common + inst + `
layout(location=0) in vec3 aC; layout(location=1) in vec3 aN; layout(location=2) in float aR; layout(location=3) in vec3 aO; layout(location=4) in vec3 aT; layout(location=5) in vec2 aS;
uniform float uLen,uWide; out vec3 vT,vC,vN; out vec4 vS0,vS1;
void main(){
  float a=ang(), sd=h1(iQ.z*1.7+aS.y*3.3)*6.283, cs=cos(sd), si=sin(sd);
  // spin each fibre around the surface normal so no two stitches share the same fuzz
  vec3 O=aO*cs+cross(aN,aO)*si+aN*dot(aN,aO)*(1.-cs), t=aT*cs+cross(aN,aT)*si+aN*dot(aN,aT)*(1.-cs);
  vec3 p=place(aC)+vec3(rot(aN.xy,a),aN.z)*aR*uThick+vec3(rot(O.xy,a),O.z)*uLen*(.5+h1(iQ.z+aS.y));
  p=warp(p+iP.xyz); vT=normalize(vec3(rot(t.xy,a),t.z)); vN=vec3(rot(aN.xy,a),aN.z);
  p+=normalize(cross(vT,uEye-p)+1e-5)*aS.x*uWide; vC=iC;
  vS0=uS0*vec4(p+vN*uTexel*2.,1.); vS1=uS1*vec4(p+vN*uTexel*2.,1.); gl_Position=uVP*vec4(p,1.);
}`;
  const fuzzFS = common + light + `
in vec3 vT,vC,vN; in vec4 vS0,vS1; out vec4 o;
void main(){ vec3 T=normalize(vT),N=normalize(vN); vec3 alb=mix(vC,sqrt(vC),.22);
  float a=sqrt(max(0.,1.-pow(dot(T,uL0),2.)))*smoothstep(-.6,.5,dot(N,uL0)), b=sqrt(max(0.,1.-pow(dot(T,uL1),2.)))*smoothstep(-.6,.5,dot(N,uL1));
  vec3 c=uFast?alb*(uE0*a*sh(uM0,vS0,1.6)*.8+uE1*.6):alb*(uE0*a*sh(uM0,vS0,1.)+uE1*b*sh(uM1,vS1,1.))*.85;
  o=vec4(c+alb*uKeep*.6,1.); }`;
  const hairVS = common + inst + `
layout(location=0) in vec3 aC; layout(location=1) in vec3 aN; layout(location=2) in float aR; layout(location=3) in vec3 aS;
uniform sampler2D uF; uniform vec2 uSpan; uniform float uWide; out vec3 vT,vC,vN; out vec4 vS0,vS1; out float vU;
vec4 field(vec2 p){ vec4 f=textureLod(uF,vec2(.5+p.x/uSpan.x,.5-p.y/uSpan.y),0.); return vec4(f.rg*2.-1.,f.ba); }
void main(){
  float a=ang(), id=iQ.z*1.37+aS.z*7.13, r1=h1(id), r2=h1(id+11.3), r3=h1(id+23.9), r4=h1(id+31.7), tuft=h1(iQ.z*3.1+floor(aS.z/9.)*5.7);
  vec3 q=place(aC)+vec3(rot(aN.xy,a),aN.z)*aR*uThick+iP.xyz;
  vec4 f=field(q.xy); float grow=smoothstep(r1*.8,r1*.8+.3,f.z);
  if(f.z<.03||grow<=0.){ gl_Position=vec4(2.,2.,2.,1.); vT=vC=vN=vec3(0); vS0=vS1=vec4(0); vU=0.; return; }
  float co=clamp(length(f.xy),0.,1.), L=mix(.7,6.5,f.w*f.w)*(.22+.78*r2*sqrt(r2))*(.45+.55*f.z)*grow;
  // unbrushed direction = fluffed every way; a clear stroke lines the hairs up, tuft by tuft
  float an=(r3-.5)*mix(6.283,1.05,smoothstep(.05,.6,co))+(tuft-.5)*.8;
  vec2 d0=rot(co>.02?f.xy/co:vec2(1,0),an); vec4 g=field(q.xy+d0*L*.75); float cg=length(g.xy);
  vec2 d1=g.z>.05&&cg>.1&&co>.1?rot(g.xy/cg,an*.8):d0; vec2 pr=vec2(-d0.y,d0.x);
  float hi=(.06+.62*r4*r4*r4)*min(1.,.25+L*.35), top=max(q.z,.3), bend=(h1(id+41.)-.5)*.5;
  vec3 P[2]; for(int k=0;k<2;k++){ float u=aS.x+(k==1?.06:0.);
    P[k]=warp(vec3(q.xy+L*(d0*u+(d1-d0)*u*u*.5+pr*(bend*u*u+u*(.05+.09*r3)*sin(u*(5.+9.*r2)+r1*6.))),mix(q.z,top,1.-exp(-5.*u))+hi*(1.-exp(-3.5*u))-hi*.6*u*u)); }
  vec3 p=P[0]; vT=normalize(P[1]-P[0]); vN=vec3(0,0,1);
  p+=normalize(cross(vT,uEye-p)+1e-5)*aS.y*uWide*(1.-.75*aS.x*aS.x);
  vC=iC*(.86+.28*h1(id+53.)); vU=aS.x*.5+r4*.5;
  vS0=uS0*vec4(p+vN*uTexel*2.,1.); vS1=uS1*vec4(p+vN*uTexel*2.,1.); gl_Position=uVP*vec4(p,1.);
}`;
  const hairFS = common + light + `
in vec3 vT,vC,vN; in vec4 vS0,vS1; in float vU; out vec4 o;
void main(){ vec3 T=normalize(vT); vec3 alb=mix(vC,sqrt(vC),.08);
  float a=sqrt(max(0.,1.-pow(dot(T,uL0),2.))), b=sqrt(max(0.,1.-pow(dot(T,uL1),2.))), deep=mix(.72,1.06,vU);
  float s0=sh(uM0,vS0,1.6); vec3 H=normalize(uL0+vec3(0,0,1)); float sp=pow(max(0.,1.-pow(dot(T,H),2.)),24.);
  vec3 c=alb*(uE0*a*s0*.8+(uFast?uE1*.65:uE1*b*.85*sh(uM1,vS1,1.)))+sqrt(vC)*uE0*sp*s0*.05;
  o=vec4((c+alb*uKeep*.8)*deep,1.); }`;
  const floorVS = common + `layout(location=0) in vec2 aP; uniform float uFloor; out vec3 vP; out vec4 vS0,vS1;
void main(){ vP=vec3(aP*4000.,uFloor); vS0=uS0*vec4(vP,1.); vS1=uS1*vec4(vP,1.); gl_Position=uVP*vec4(vP,1.); }`;
  const floorFS = common + light + `in vec3 vP; in vec4 vS0,vS1; uniform vec3 uCol; uniform vec2 uHalf; out vec4 o;
void main(){ vec2 q=max(abs(vP.xy)-uHalf,0.); float ao=uFast?mix(.45,1.,smoothstep(0.,3.,length(q))):1.;
  o=vec4(uCol*(uE0*uL0.z*sh(uM0,vS0,2.5)+(uFast?uE1*ao:uE1*uL1.z*sh(uM1,vS1,1.))),1.); }`;
  const fullVS = `#version 300 es
layout(location=0) in vec2 aP; out vec2 u; void main(){u=aP*.5+.5;gl_Position=vec4(aP,0,1);}`;
  const copyFS = `#version 300 es
precision highp float; in vec2 u; uniform sampler2D t; out vec4 o; void main(){o=texture(t,u);}`;
  const showFS = `#version 300 es
precision highp float; in vec2 u; uniform sampler2D t; uniform float uN; out vec4 o;
void main(){ vec4 c=texture(t,u)/uN; float a=clamp(c.a,0.,1.); vec3 x=a>0.?c.rgb/a:vec3(0);
  float m=max(x.r,max(x.g,x.b)); if(m>.8) x*=(.8+.2*(1.-exp(-(m-.8)/.2)))/m; // gentle shoulder that keeps hue
  x=mix(x*12.92,1.055*pow(max(x,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,x));
  x+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.; o=vec4(clamp(x,0.,1.)*a,a); }`;
  const nullFS = `#version 300 es
precision highp float; void main(){}`;

  // How much work each picture takes. Saved images always use FULL.
  const FULL = { passes: 160, shadow: 3072, dpr: 2, fuzz: 1, hair: 1, hairShadow: .35 };
  const LIGHT = { passes: 48, shadow: 1536, dpr: 1, fuzz: .4, hair: .45, hairShadow: .15 };
  const SLOW = 50; // milliseconds per pass above which a device counts as struggling

  function create(canvas, onProgress, onSlow = () => {}) {
    let Q = FULL;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    const floats = gl.getExtension('EXT_color_buffer_float'), blend32 = floats && gl.getExtension('EXT_float_blend');
    if (!floats && !gl.getExtension('EXT_color_buffer_half_float')) return null;
    const prog = (vs, fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
        if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
        gl.attachShader(p, h);
      }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i); u[q.name] = [gl.getUniformLocation(p, q.name), q.type]; }
      const set = o => { for (const k in o) { const q = u[k]; if (!q) continue; const [l, t] = q, x = o[k];
        if (t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(l, false, x); else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, x); else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, x);
        else if (t === gl.FLOAT) gl.uniform1f(l, x); else gl.uniform1i(l, x); } };
      return { use(o) { gl.useProgram(p); set(o); }, set };
    };
    const P = { yarn: prog(yarnVS, yarnFS), depth: prog(yarnVS, nullFS), fuzz: prog(fuzzVS, fuzzFS), hair: prog(hairVS, hairFS), hairDepth: prog(hairVS, nullFS), floor: prog(floorVS, floorFS), copy: prog(fullVS, copyFS), show: prog(fullVS, showFS) };

    const buf = (d, t = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; };
    function vao(mesh, layout, stride, ib) {
      const a = gl.createVertexArray(); gl.bindVertexArray(a);
      const vb = buf(mesh.v); let off = 0;
      layout.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4); off += n; });
      const eb = buf(mesh.ix, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindBuffer(gl.ARRAY_BUFFER, ib); off = 0;
      [4, 4, 3].forEach((n, i) => { gl.enableVertexAttribArray(8 + i); gl.vertexAttribPointer(8 + i, n, gl.FLOAT, false, 44, off * 4); gl.vertexAttribDivisor(8 + i, 1); off += n; });
      gl.bindVertexArray(null);
      return { a, n: mesh.ix.length, bufs: [vb, eb] };
    }
    const quad = gl.createVertexArray(); gl.bindVertexArray(quad); buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

    // shadow maps
    let SM = 0, maps = [];
    const makeMaps = () => { const want = Math.min(Q.shadow, gl.getParameter(gl.MAX_TEXTURE_SIZE)); if (want === SM) return; SM = want;
      maps.forEach(m => { gl.deleteTexture(m.t); gl.deleteFramebuffer(m.f); }); maps = [0, 1].map(() => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); return { t, f };
    }); };
    makeMaps();

    // brushing layer
    const furT = gl.createTexture(); let fur = null, furDirty = false, pads = [1, 1];
    function syncFur() {
      if (!furDirty || !fur) return; furDirty = false;
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, furT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fur.w, fur.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, Brush.pack(fur));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.activeTexture(gl.TEXTURE0);
      // only stitches that were brushed get hairs, so an unbrushed piece costs nothing extra
      const [W, Hh] = pads, reach = Math.max(1, Math.ceil(Brush.R / S.scale));
      for (const b of batches) {
        const o = [], d = b.d;
        for (let i = 0; i < d.length; i += 11) {
          const x = Math.floor((.5 + d[i] / W) * fur.w), y = Math.floor((.5 - d[i + 1] / Hh) * fur.h); let on = false;
          for (let v = -reach; v <= reach && !on; v++) for (let u = -reach; u <= reach; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < fur.w && Y < fur.h && fur.d[(Y * fur.w + X) * 4 + 2] > .03) { on = true; break; } }
          if (on) for (let k = 0; k < 11; k++) o.push(d[i + k]);
        }
        b.hn = o.length / 11; gl.bindBuffer(gl.ARRAY_BUFFER, b.hb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(o), gl.DYNAMIC_DRAW);
      }
    }
    // half the width of a hair; big charts get fewer, slightly thicker ones
    const hairW = () => .0062 * Math.sqrt(280 / batches[0].many);
    // share: how many of the hairs to draw
    function drawHair(p, u, share) {
      if (!fur || !batches.some(b => b.hn)) return;
      p.use({ ...u, uF: 2, uSpan: pads }); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, furT); gl.activeTexture(gl.TEXTURE0); gl.disable(gl.CULL_FACE);
      for (const b of batches) if (b.hn) { gl.bindVertexArray(b.hair.a); gl.drawElementsInstanced(gl.TRIANGLES, Math.round(b.hair.n / (HS * 6) * share) * HS * 6, gl.UNSIGNED_INT, 0, b.hn); }
    }

    // colour targets
    let T = null;
    function targets(w, h) {
      if (T && T.w === w && T.h === h) return;
      if (T) { T.tex.forEach(t => gl.deleteTexture(t)); T.fb.forEach(f => gl.deleteFramebuffer(f)); T.rb.forEach(r => gl.deleteRenderbuffer(r)); }
      T = { w, h, tex: [], fb: [], rb: [] };
      const tex = f => { const t = gl.createTexture(); T.tex.push(t); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      const fbo = (t, depth) => { const f = gl.createFramebuffer(); T.fb.push(f); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        if (depth) { const r = gl.createRenderbuffer(); T.rb.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); } return f; };
      T.scene = tex(gl.RGBA16F); T.sceneF = fbo(T.scene, true);
      T.sum = tex(blend32 ? gl.RGBA32F : gl.RGBA16F); T.sumF = fbo(T.sum, false);
      if (w * h < 7e6) { // smooth edges while moving
        const f = gl.createFramebuffer(); T.fb.push(f); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        const s = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0] || 0);
        for (const [fmt, at] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); T.rb.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) T.ms = f;
      }
    }

    // ---------- scene ----------
    let batches = [], half = [1, 1], S = {}, cam = { yaw: 0, pitch: 0, dist: 100, x: 0, y: 0 };
    const FOV = 24 * Math.PI / 180;
    // chart: {cols, rows, idx, palette}; s: settings
    let chartNow = null;
    function build(chart, s) {
      chartNow = chart; S = s; const k = s.scale, b = s.border, cols = (chart.cols + 2 * b) * k, rows = (chart.rows + 2 * b) * k, H = s.height;
      const pal = chart.palette.map(h => Grid.rgb(h).map(v => Math.max(.006, Grid.lin(v))));
      const at = (c, r) => { c = Math.floor(c / k) - b; r = Math.floor(r / k) - b; return pal[c < 0 || r < 0 || c >= chart.cols || r >= chart.rows ? s.edge : chart.idx[r * chart.cols + c]] || pal[0]; };
      const kinds = s.stitch === 'knit' ? ['knit'] : ['scA', 'scB'], lists = Object.fromEntries([...kinds, 'edge'].map(q => [q, []]));
      half = [cols / 2, rows * H / 2];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const kind = kinds[(rows - 1 - r) % kinds.length], y = half[1] - (r + .5) * H, pair = kinds.length > 1 ? ((rows - 1 - r) % 2 ? -.05 : .05) * H : 0;
        lists[kind].push(c - half[0] + .5, y + pair, 0, 0, 1, 1, r * 211 + c * 1.37 + 1, 0, ...at(c, r));
      }
      const e = pal[s.edge] || pal[0], per = .86, o = .1;
      const side = (len, f, a) => { const n = Math.max(2, Math.round(len / per)), st = len / n; for (let i = 0; i < n; i++) { const [x, y] = f(-len / 2 + (i + .5) * st); lists.edge.push(x, y, -.02, a, 1, st / per, 9000 + a * 77 + i * 1.31, 0, ...e); } };
      const X = half[0] + o, Y = half[1] - .06 * H;
      side(2 * Y, t => [-X, t], 0); side(2 * Y, t => [X, -t], Math.PI); side(2 * X, t => [-t, Y], Math.PI / 2); side(2 * X, t => [t, -Y], -Math.PI / 2);
      half = [X + .3, Y + .3]; pads = [(chart.cols + 2 * Brush.PAD) * k, (chart.rows + 2 * Brush.PAD) * k * H]; furDirty = true;
      batches.forEach(q => { [q.hi, q.lo, q.fz, q.hair].forEach(m => { m.bufs.forEach(z => gl.deleteBuffer(z)); gl.deleteVertexArray(m.a); }); gl.deleteBuffer(q.ib); gl.deleteBuffer(q.hb); });
      const N = cols * rows, lite = Q === LIGHT, seg = lite ? (N > 7000 ? 16 : 22) : N > 16000 ? 20 : N > 7000 ? 30 : 44, rad = lite ? (N > 7000 ? 6 : 8) : N > 16000 ? 8 : N > 7000 ? 10 : 14;
      batches = Object.entries(lists).map(([kind, d]) => {
        const L = shapes[kind](H), ib = buf(new Float32Array(d)), sg = kind[0] === 's' ? Math.round(seg * .55) : seg, hi = tube(L, sg, rad), lo = tube(L, Math.max(10, sg >> 1), 7);
        const count = N > 16000 ? 24 : N > 7000 ? 60 : 130;
        const hb = gl.createBuffer(), many = Math.round(Math.max(16, Math.min(280, 1000000 / N)));
        return { d, many, hb, hn: 0, hair: vao(hairs(hi.frames, many), [3, 3, 1, 3], 10, hb), ib, n: d.length / 11, hi: vao(hi, [3, 3, 3, 3], 12, ib), lo: vao(lo, [3, 3, 3, 3], 12, ib), fz: vao(fuzz(hi.frames, count, 4), [3, 3, 1, 3, 3, 2], 15, ib) };
      });
      // fuzz vertices are 15 floats: 3 centre, 3 normal, 1 radius, 3 offset, 3 tangent, 2 side+id
      gl.bindVertexArray(null); restart();
    }

    function camera(w, h, jx = 0, jy = 0) {
      const cp = Math.cos(cam.pitch), t = [cam.x, cam.y, 0], e = V.add(t, V.mul([Math.sin(cam.yaw) * Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.sin(cam.pitch), cp], cam.dist));
      const v = look(e, t, [-Math.sin(cam.yaw), Math.cos(cam.yaw), 0]), n = Math.max(.5, cam.dist * .05), f = cam.dist * 12, s = 1 / Math.tan(FOV / 2), a = w / h, fit = a < 1 ? a : 1;
      const p = new Float32Array([s * fit / a, 0, 0, 0, 0, s * fit, 0, 0, jx * 2 / w, jy * 2 / h, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
      return { eye: e, vp: mul(p, v) };
    }
    // the part of the fabric in view, so close-ups get sharp shadows
    function visible(c) {
      const m = c.vp, det = (a, b, d, e) => a * e - b * d; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const u of [-1, 1]) for (const v of [-1, 1]) {
        const A = m[0] - u * m[3], B = m[4] - u * m[7], E = u * m[15] - m[12], C = m[1] - v * m[3], D = m[5] - v * m[7], F = v * m[15] - m[13], d = det(A, B, C, D);
        const x = (E * D - B * F) / d, y = (A * F - E * C) / d, wv = m[3] * x + m[7] * y + m[15];
        if (!(wv > 0)) return [-half[0] - 6, half[0] + 6, -half[1] - 6, half[1] + 6];
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return [Math.max(x0 - 3, -half[0] - 6), Math.min(x1 + 3, half[0] + 6), Math.max(y0 - 3, -half[1] - 6), Math.min(y1 + 3, half[1] + 6)];
    }
    function sun(L, box) {
      const v = look(V.mul(L, 1), [0, 0, 0], Math.abs(L[1]) > .95 ? [1, 0, 0] : [0, 1, 0]); let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
      for (const x of [box[0], box[1]]) for (const y of [box[2], box[3]]) for (const z of [-3, 2]) for (let k = 0; k < 3; k++) { const q = v[k] * x + v[4 + k] * y + v[8 + k] * z + v[12 + k]; a[k] = Math.min(a[k], q); b[k] = Math.max(b[k], q); }
      const s = [0, 1, 2].map(k => 2 / Math.max(1e-3, b[k] - a[k])), o = [0, 1, 2].map(k => -(a[k] + b[k]) / Math.max(1e-3, b[k] - a[k]));
      return { m: mul(new Float32Array([s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, -s[2], 0, o[0], o[1], -o[2], 1]), v), texel: Math.max(b[0] - a[0], b[1] - a[1]) / SM };
    }
    const yarnU = () => ({ uThick: S.thick, uHand: S.hand, uAmp: S.ply, uTwist: 7.5 });
    function shadow(i, s, L) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, maps[i].f); gl.viewport(0, 0, SM, SM); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
      P.depth.use({ ...yarnU(), uVP: s.m, uS0: s.m, uS1: s.m, uTexel: 0, uEye: [0, 0, 1] });
      for (const b of batches) { gl.bindVertexArray(b.lo.a); gl.drawElementsInstanced(gl.TRIANGLES, b.lo.n, gl.UNSIGNED_INT, 0, b.n); }
      drawHair(P.hairDepth, { ...yarnU(), uVP: s.m, uS0: s.m, uS1: s.m, uTexel: 0, uEye: V.mul(L, 1e3), uWide: hairW() / Q.hairShadow }, Q.hairShadow);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    const keyDir = () => { const a = S.angle * Math.PI / 180, z = .32 + .5 * S.lift; return V.norm([Math.cos(a) * Math.sqrt(1 - z * z), Math.sin(a) * Math.sqrt(1 - z * z), z]); };
    // one frame. i < 0 : fast preview; otherwise sample number i
    function draw(fb, w, h, i, clear) {
      syncFur();
      const fast = i < 0, c = camera(w, h, fast ? 0 : halton(i + 1, 2) - .5, fast ? 0 : halton(i + 1, 3) - .5), box = visible(camera(w, h)), K = keyDir();
      let L0 = K, L1 = [0, 0, 1];
      if (!fast) {
        const r = Math.sqrt(halton(i + 1, 5)) * S.soft, a = 2 * Math.PI * halton(i + 1, 7), x = V.norm(V.cross(K, [0, 0, 1])), y = V.cross(K, x);
        L0 = V.norm(V.add(K, V.add(V.mul(x, r * Math.cos(a)), V.mul(y, r * Math.sin(a))))); if (L0[2] < .1) L0 = V.norm([L0[0], L0[1], .1]);
        const u = halton(i + 1, 11) * .97, q = 2 * Math.PI * halton(i + 1, 13); L1 = [Math.sqrt(u) * Math.cos(q), Math.sqrt(u) * Math.sin(q), Math.sqrt(1 - u)];
      }
      const s0 = sun(L0, box), s1 = fast ? s0 : sun(L1, box); shadow(0, s0, L0); if (!fast) shadow(1, s1, L1);
      // flat cloth facing up ends up at the colour that was picked
      const dome = .42, key = (1 - dome) / K[2], e1 = fast ? dome * .95 : dome / Math.max(L1[2], .17);
      const U = { ...yarnU(), uVP: c.vp, uEye: c.eye, uS0: s0.m, uS1: s1.m, uTexel: Math.max(s0.texel, s1.texel), uM0: 0, uM1: 1, uL0: L0, uL1: L1, uE0: [key * 1.03, key, key * .95], uE1: [e1 * .97, e1, e1 * 1.05], uFast: fast, uKeep: .2 };
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      [0, 1].forEach(k => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, maps[k].t); });
      P.yarn.use(U); for (const b of batches) { gl.bindVertexArray(b.hi.a); gl.drawElementsInstanced(gl.TRIANGLES, b.hi.n, gl.UNSIGNED_INT, 0, b.n); }
      gl.disable(gl.CULL_FACE);
      if (S.fuzz > .01) { P.fuzz.use({ ...U, uLen: .5 + S.fuzz * 1.1, uWide: .009 / Math.sqrt(Q.fuzz) }); for (const b of batches) { gl.bindVertexArray(b.fz.a); gl.drawElementsInstanced(gl.TRIANGLES, Math.round(b.fz.n / 24 * Math.min(1, S.fuzz * 1.2) * Q.fuzz) * 24, gl.UNSIGNED_INT, 0, b.n); } }
      // far away, fewer and wider hairs look the same and draw faster
      const near = Math.min(w, h) / (2 * cam.dist * Math.tan(FOV / 2)), share = Q.hair * (fast ? .3 : Math.max(.5, Math.min(1, near / 45)));
      drawHair(P.hair, { ...U, uWide: hairW() / share * (fast ? .8 : 1) }, share);
      if (!clear) { P.floor.use({ ...U, uCol: Grid.rgb(S.floor).map(Grid.lin), uFloor: -.8 - S.hand * .75, uHalf: half }); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.activeTexture(gl.TEXTURE0);
    }
    function sample(i, w, h, clear) {
      draw(T.sceneF, w, h, i, clear);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.sumF); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST);
      if (!i) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); P.copy.use({ t: 0 }); gl.bindTexture(gl.TEXTURE_2D, T.scene); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND);
    }
    function show(tex, n) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); P.show.use({ t: 0, uN: n }); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

    // ---------- loop ----------
    let strikes = 0, n = 0, dirty = true, idleAt = 0, busy = false, last = 0, per = 1;
    function restart() { dirty = true; n = 0; idleAt = performance.now() + 140; }
    function size() { const d = Math.min(Q.dpr, devicePixelRatio || 1), w = Math.max(2, Math.round(canvas.clientWidth * d)), h = Math.max(2, Math.round(canvas.clientHeight * d)); if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h; restart(); } }
    function frame(now) {
      requestAnimationFrame(frame); if (busy || !batches.length || gl.isContextLost()) return; size();
      const w = canvas.width, h = canvas.height; targets(w, h);
      if (dirty) {
        dirty = false; draw(T.ms || T.sceneF, w, h, -1, false);
        if (T.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.sceneF); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
        show(T.scene, 1); onProgress(0); last = 0;
      } else if (now > idleAt && n < Q.passes) {
        if (last) { const dt = now - last; per = Math.max(1, Math.min(6, per + (dt < 24 ? 1 : dt > 45 ? -1 : 0))); } last = now;
        for (let k = 0; k < per && n < Q.passes && !dirty; k++) {
          // time one pass for real by waiting for the graphics card; frame timing alone is fooled by background tabs
          const time = Q === FULL && n === 3; if (time) wait(); const t = performance.now(); sample(n++, w, h, false);
          if (time) { wait(); clock(performance.now() - t); }
        }
        if (n >= 12) show(T.sum, n); onProgress(n / Q.passes);
      }
    }
    requestAnimationFrame(frame);
    const wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, T.sceneF); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4)); };
    const clock = ms => { strikes = ms > SLOW ? strikes + 1 : 0; if (strikes >= 2) { strikes = 0; onSlow(ms); } else if (strikes) restart(); };
    const use = q => { if (q === Q) return; Q = q; strikes = 0; makeMaps(); if (chartNow) build(chartNow, S); };

    return {
      quality(light) { use(light ? LIGHT : FULL); },
      gl, cam, build, restart, set(s) { S = s; restart(); }, state: () => ({ n, max: Q.passes, per }),
      half: () => half, FOV,
      setFur(f) { fur = f; furDirty = true; restart(); },
      // screen point (0..1) to a spot on the fabric, and back
      hit(u, v) {
        const w = canvas.clientWidth, h = canvas.clientHeight, m = camera(w, h).vp, X = u * 2 - 1, Y = 1 - v * 2, z = .3;
        const A = m[0] - X * m[3], B = m[4] - X * m[7], E = X * (m[11] * z + m[15]) - m[8] * z - m[12], C = m[1] - Y * m[3], D = m[5] - Y * m[7], F = Y * (m[11] * z + m[15]) - m[9] * z - m[13], d = A * D - B * C;
        return [(E * D - B * F) / d, (A * F - E * C) / d];
      },
      spot(x, y) { const m = camera(canvas.clientWidth, canvas.clientHeight).vp, z = .3, q = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / q * .5 + .5, .5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q * .5]; },
      // move back and sideways until all four corners sit inside the picture
      fit(fill = .88) {
        const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; cam.x = cam.y = 0; cam.dist = Math.max(...half) * 6;
        for (let it = 0; it < 8; it++) {
          const m = camera(w, h).vp, b = [9, -9, 9, -9];
          for (const x of [-half[0], half[0]]) for (const y of [-half[1], half[1]]) { const q = m[3] * x + m[7] * y + m[15], u = (m[0] * x + m[4] * y + m[12]) / q, v = (m[1] * x + m[5] * y + m[13]) / q; b[0] = Math.min(b[0], u); b[1] = Math.max(b[1], u); b[2] = Math.min(b[2], v); b[3] = Math.max(b[3], v); }
          const k = cam.dist * Math.tan(FOV / 2) / Math.min(w, h), dx = (b[0] + b[1]) / 2 * w * k, dy = (b[2] + b[3]) / 2 * h * k / Math.max(.4, Math.cos(cam.pitch));
          cam.x += dx * Math.cos(cam.yaw) - dy * Math.sin(cam.yaw); cam.y += dx * Math.sin(cam.yaw) + dy * Math.cos(cam.yaw);
          cam.dist *= Math.max(b[1] - b[0], b[3] - b[2]) / 2 / fill;
        }
        restart();
      },
      // finish the picture right away instead of over many frames
      settle(N = Q.passes) { size(); targets(canvas.width, canvas.height); dirty = false; for (n = 0; n < N;) sample(n++, canvas.width, canvas.height, false); n = Q.passes; show(T.sum, N); onProgress(1); },
      async png(long, clear, tick) {
        busy = true; const was = Q; use(FULL); const w0 = canvas.width, h0 = canvas.height, k = Math.min(long, 4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)) / Math.max(w0, h0), w = Math.round(w0 * k), h = Math.round(h0 * k), N = 140;
        try {
          canvas.width = w; canvas.height = h; targets(w, h);
          for (let i = 0; i < N; i++) { sample(i, w, h, clear); if (i % 2) { if (i > 8) show(T.sum, i + 1); tick((i + 1) / N); await new Promise(r => setTimeout(r)); } }
          show(T.sum, N); return await new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('The image was too large for this device.')), 'image/png'));
        } finally { canvas.width = w0; canvas.height = h0; use(was); busy = false; restart(); }
      }
    };
  }
  return { create };
})();
