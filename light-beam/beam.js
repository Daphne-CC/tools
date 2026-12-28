// Draws the picture lit by a flashlight. The light has a real position in the 3D scene: it fades with distance and with
// the angle it strikes at, things throw shadows on what's behind them, and a little light bounces back.
// Shadows: the bulb has a size, so several rays go to different spots on it. That gives shadows that are sharp where things
// touch and softer further away. Each thing is as thick as it is guessed to be, so light also gets past behind it.
window.Beam = (() => {
  const VS = `#version 300 es
in vec2 p; out vec2 uv0; void main(){ uv0=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0,1); }`;
  const BASE = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uMap; uniform vec2 uSpan; uniform vec3 uL,uJ;
vec3 spot(vec2 u,float z){ return vec3((u.x-.5)*uSpan.x*z,(.5-u.y)*uSpan.y*z,z); }
vec2 seen(vec3 p){ return vec2(p.x/p.z/uSpan.x+.5,.5-p.y/p.z/uSpan.y); }
// nearness and facing. Never a mix of two things: at an outline, this point belongs to one side or the other
vec4 surf(vec2 u){ ivec2 S=textureSize(uMap,0); vec2 x=u*vec2(S)-.5; ivec2 i=ivec2(floor(x)); vec2 f=x-vec2(i); vec4 t[4]; float w[4]; float lo=9.,hi=0.,m=0.;
  for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); t[k]=texelFetch(uMap,clamp(i+o,ivec2(0),S-1),0); w[k]=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y); lo=min(lo,t[k].x); hi=max(hi,t[k].x); m+=w[k]*t[k].x; }
  float c=(lo+hi)*.5; bool cut=hi-lo>.03*(.4+hi), near=m>c; vec4 a=vec4(0.); float n=0.; for(int k=0;k<4;k++) if(!cut||(t[k].x>c)==near){ a+=t[k]*w[k]; n+=w[k]; } return a/max(n,1e-5); }
float speck(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
  // how much of the bulb can each point see? -> share, how blurry the shadow is, nearness
  const DARK = BASE + `in vec2 uv0; out vec4 o; uniform sampler2D uBody; uniform float uBulb,uTall;
void main(){ vec2 uv=uv0+uJ.xy; vec4 m=surf(uv); vec3 N=normalize(m.yzw), P=spot(uv,1./m.x), D=uL-P; float l=length(D); D/=l;
  if(dot(N,D)<-.3){ o=vec4(1.,0.,m.x,1.); return; }
  vec3 X=normalize(cross(D,vec3(.31,.95,.07))), Y=cross(D,X), A=P+(N*.007+D*.004)*P.z; float j=fract(speck(gl_FragCoord.xy)+uJ.z), j2=fract(speck(gl_FragCoord.yx+17.3)+uJ.z*7.), open=0., gap=0., hits=0.; ivec2 S=textureSize(uBody,0);
  for(int r=0;r<RAYS;r++){ float a=6.2832*(float(r)*.618034+j), rad=sqrt((float(r)+.5)/float(RAYS))*uBulb; vec3 L=uL+(X*cos(a)+Y*sin(a))*rad; float s=1., was=0.;
    for(int i=0;i<STEPS;i++){ float t=(float(i)+fract(j2+float(r)*.381966))/float(STEPS); t=t*t*.97+.002; vec3 p=mix(A,L,t); if(p.z<.12) break; vec2 u=seen(p), off2=max(abs(u-.5)-.5,0.); float off=max(off2.x,off2.y), in_=1.-smoothstep(.03,.3,off); if(in_<=0.) break; // things cut off by the frame go on a little beyond it
      vec2 b=texelFetch(uBody,clamp(ivec2(u*vec2(S)),ivec2(0),S-1),0).xy; float g=p.z-1./b.x, stepz=abs(L.z-A.z)*(t-was); was=t;
      float e=(.006+.05*t)*P.z, h=smoothstep(e,e*1.8,g)*(1.-smoothstep(b.y+stepz,(b.y+stepz)*1.25+.02,g))*in_; if(h>.02){ s=min(s,1.-h); gap+=t*h; hits+=h; if(s<.05){ s=0.; break; } } }
    open+=s; }
  float t=hits>0.?gap/hits:0.; o=vec4(open/float(RAYS),hits>0.?uBulb*t/max(1.-t,.1)/(uSpan.y*P.z)*uTall:0.,m.x,1.); }`.replaceAll('RAYS', 6).replaceAll('STEPS', 30);
  // evens out the grain left by using few rays, only as far as the shadow is soft, and never onto another surface
  const EVEN = `#version 300 es
precision highp float; uniform sampler2D uDark; uniform ivec2 uPart,uWay; out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 c=texelFetch(uDark,p,0); float wide=c.y; for(int i=-6;i<=6;i+=3){ vec4 t=texelFetch(uDark,clamp(p+uWay*i,ivec2(0),uPart-1),0); if(abs(t.z-c.z)<.03*c.z) wide=max(wide,t.y); }
  float r=clamp(wide*.8,.7,9.), a=0., n=0.; for(int i=-4;i<=4;i++){ float x=float(i)/4.; ivec2 d=uWay*int(round(x*r)); vec4 t=texelFetch(uDark,clamp(p+d,ivec2(0),uPart-1),0); float w=exp(-x*x*2.)*exp(-abs(t.z-c.z)/c.z*45.); a+=t.x*w; n+=w; } o=vec4(a/n,wide,c.z,1.); }`;
  const FS = BASE + `in vec2 uv0; out vec4 o; vec2 uv;
uniform sampler2D uPhoto,uName,uDark; uniform ivec2 uPart; uniform vec2 uSize; uniform vec3 uDir,uHit,uHitN,uHitC; uniform float uWide,uPower,uRoom,uHaze,uGrain,uTone; uniform bool uShapes;
vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
// a flashlight's pattern: bright centre, even middle, faint ring, soft edge
float cone(vec3 p){ vec3 d=p-uL; float l=length(d), a=acos(clamp(dot(d/l,uDir),-1.,1.))/uWide;
  float s=1.25*exp(-a*a*8.)+.85*(1.-smoothstep(.8,1.02,a))+.12*exp(-pow((a-.84)*16.,2.))+.05*exp(-a*a*.55); return s*(1.+.025*sin(a*31.))/(.12+l*l); }
// shadows are worked out at half size; take the ones that belong to this surface
vec2 shade(vec2 u,float q){ ivec2 S=uPart; vec2 x=(vec2(u.x,1.-u.y))*vec2(S)-.5; ivec2 i=ivec2(floor(x)); vec2 f=x-vec2(i), a=vec2(0.); float n=0.;
  for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); vec4 t=texelFetch(uDark,clamp(i+o,ivec2(0),S-1),0); float w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)+.001; w*=exp(-abs(t.z-q)/q*60.)+1e-5; a+=t.xy*w; n+=w; } return a/n; }
float tick(float v){ float w=fwidth(v)*1.1; float f=abs(fract(v-.5)-.5); return 1.-smoothstep(0.,w,f); }
void main(){
  uv=uv0+uJ.xy; vec4 m=surf(uv); vec3 N=normalize(m.yzw), P=spot(uv,1./m.x), W=normalize(-P); vec3 c=lin(texture(uPhoto,uv).rgb); vec4 k=texture(uName,uv); float solid=smoothstep(.3,.7,k.a);
  float j=fract(speck(gl_FragCoord.xy)+uJ.z);
  // fine relief: small dark-light changes in the picture become small bumps
  vec2 e=1.4/uSize; float gx=lum(texture(uPhoto,uv+vec2(e.x,0)).rgb)-lum(texture(uPhoto,uv-vec2(e.x,0)).rgb), gy=lum(texture(uPhoto,uv+vec2(0,e.y)).rgb)-lum(texture(uPhoto,uv-vec2(0,e.y)).rgb);
  vec2 g=clamp(vec2(gx,-gy),-.25,.25)*uGrain; vec3 B=normalize(N-vec3(g,0)+N*dot(vec3(g,0),N));
  // even out light that was already in the photo, so the flashlight decides what is bright
  float bl=lum(lin(textureLod(uPhoto,uv,6.5).rgb)); vec3 alb=c*mix(1.,clamp(uTone/(bl+.02),.6,2.6),.55);
  if(uShapes){ alb=lin(k.rgb)*.8; float ln=solid*max(max(tick(P.x*3.)*(1.-abs(N.x)),tick(P.y*3.)*(1.-abs(N.y))),tick(P.z*3.)*(1.-abs(N.z))); alb=mix(alb,alb*.35,ln*.8); B=N; c=alb*(.55+.45*max(0.,dot(N,normalize(vec3(-.4,.8,-.6))))); }
  vec3 d=uL-P; float l=length(d); d/=l; float nl=dot(B,d), face=solid*smoothstep(-.04,.12,dot(N,d));
  float lit=cone(P)*uPower, s=shade(uv0,m.x).x; vec3 warm=vec3(1.,.93,.8);
  vec3 H=normalize(d+W); float sp=pow(max(0.,dot(B,H)),38.)*(.04+.5*pow(1.-max(0.,dot(W,H)),5.))*3.;
  vec3 r=c*uRoom+(alb*max(0.,nl)+sp*.35)*face*warm*lit*s;
  vec3 b=uHit+uHitN*.22-P; float bd=dot(b,b); r+=solid*alb*uHitC*warm*uPower*.032*max(0.,.35+.65*dot(N,normalize(b)))/(.25+bd);
  if(uHaze>0.){ float h=0., far=min(P.z,6.); vec3 v=P/P.z; for(int i=0;i<20;i++){ float z=mix(.15,far,(float(i)+j)/20.); h+=cone(v*z); } r+=warm*h/20.*far*uHaze*uPower*.03; }
  float x=max(r.r,max(r.g,r.b)); if(x>.7) r*=(.7+.3*(1.-exp(-(x-.7)/.45)))/x; r=mix(r,vec3(max(r.r,max(r.g,r.b))),smoothstep(2.,9.,x)*.35);
  o=vec4(r,1.);
}`;
  const SHOW = `#version 300 es
precision highp float; in vec2 uv0; out vec4 o; uniform sampler2D uSum; uniform vec4 uPart;
void main(){ vec3 c=texture(uSum,min(vec2(uv0.x,1.-uv0.y)*uPart.xy,uPart.zw)).rgb; c=mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c)); o=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.); }`;
  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl || !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
    const prog = fs => { const P = gl.createProgram(); gl.bindAttribLocation(P, 0, 'p'); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(P, h); }
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P)); return P; }, P = prog(FS), Q = prog(SHOW), D = prog(DARK), E = prog(EVEN);
    gl.useProgram(Q); const part = gl.getUniformLocation(Q, 'uPart'); gl.uniform1i(gl.getUniformLocation(Q, 'uSum'), 3);
    const d = n => gl.getUniformLocation(D, n), e = n => gl.getUniformLocation(E, n), half = [0, 1].map(() => ({ t: gl.createTexture(), f: gl.createFramebuffer() })); let hw = 0, hh = 0;
    gl.useProgram(D); gl.uniform1i(d('uMap'), 1); gl.uniform1i(d('uBody'), 4); gl.useProgram(P); gl.uniform1i(gl.getUniformLocation(P, 'uDark'), 5);
    const u = n => gl.getUniformLocation(P, n), at = 0; gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const tex = ['uPhoto', 'uMap', 'uName'].map((n, i) => { const t = gl.createTexture(); gl.uniform1i(u(n), i); return t; }); tex[4] = gl.createTexture();
    const put = (i, min, mag, up) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); up(); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE); let ready = false;
    // several slightly shifted passes are averaged while the light rests, which smooths edges and shadows
    const sum = gl.createTexture(), fb = gl.createFramebuffer(); let sw = 0, sh = 0;
    function sheet() { if (sw === canvas.width && sh === canvas.height) return false; sw = canvas.width; sh = canvas.height; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, sum); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, sw, sh, 0, gl.RGBA, gl.HALF_FLOAT, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
      hw = Math.ceil(sw / 2); hh = Math.ceil(sh / 2); half.forEach(({ t, f }, i) => { gl.activeTexture(gl.TEXTURE5 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, hw, hh, 0, gl.RGBA, gl.HALF_FLOAT, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); }); return true; }
    const spread = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    const hue = i => { const h = (i * .381966 + .07) % 1, f = n => { const k = (n + h * 12) % 12; return .6 - .19 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)].map(v => Math.round(v * 255)); };
    return {
      gl, max, hue,
      load(photo, map) {
        const L = gl.LINEAR; put(0, gl.LINEAR_MIPMAP_LINEAR, L, () => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, photo); gl.generateMipmap(gl.TEXTURE_2D); });
        const X = gl.NEAREST; put(1, X, X, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, map.W, map.H, 0, gl.RGBA, gl.FLOAT, map.data)); put(4, X, X, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, map.W, map.H, 0, gl.RG, gl.FLOAT, map.body));
        const c = new Uint8Array(map.W * map.H * 4), seen = {}; map.label.forEach((l, i) => { const k = seen[l] ||= l === 98 ? [38, 44, 58] : l === 99 ? [150, 146, 140] : hue(l < 99 ? l : l - 100 + map.planes.length); c[i * 4] = k[0]; c[i * 4 + 1] = k[1]; c[i * 4 + 2] = k[2]; c[i * 4 + 3] = l === 98 ? 0 : 255; });
        put(2, L, L, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, map.W, map.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, c));
        for (const [p, k] of [[D, d], [P, u]]) { gl.useProgram(p); gl.uniform2f(k('uSpan'), map.ax, map.ay); } ready = true;
      },
      // n: how many passes are already in the picture
      // fine: below 1 draws fewer pixels, for speed
      draw(s, n = 0, fine = 1) {
        if (!ready) return; if (sheet()) n = 0; const w = Math.round(canvas.width * fine), h = Math.round(canvas.height * fine), a = Math.ceil(w / 2), b = Math.ceil(h / 2), J = [n ? (spread(n, 2) - .5) * 1.3 / canvas.width : 0, n ? (spread(n, 3) - .5) * 1.3 / canvas.height : 0, spread(n, 5)];
        // 1. shadows, at half size, evened out across and then down
        gl.viewport(0, 0, a, b); gl.useProgram(D); gl.bindFramebuffer(gl.FRAMEBUFFER, half[0].f); gl.uniform3fv(d('uJ'), J); gl.uniform3fv(d('uL'), s.uL); gl.uniform1f(d('uBulb'), s.uBulb); gl.uniform1f(d('uTall'), b); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.useProgram(E); gl.uniform2i(e('uPart'), a, b); for (const i of [0, 1]) { gl.bindFramebuffer(gl.FRAMEBUFFER, half[1 - i].f); gl.uniform1i(e('uDark'), 5 + i); gl.uniform2i(e('uWay'), 1 - i, i); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        // 2. the picture in that light
        gl.useProgram(P); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.uniform3fv(u('uJ'), J); gl.uniform2i(u('uPart'), a, b); gl.viewport(0, 0, w, h); gl.uniform2f(u('uSize'), Math.min(canvas.width, 1600), Math.min(canvas.height, 1600));
        for (const k of ['uL', 'uDir', 'uHit', 'uHitN', 'uHitC']) gl.uniform3fv(u(k), s[k]); for (const k of ['uWide', 'uPower', 'uRoom', 'uHaze', 'uGrain', 'uTone']) gl.uniform1f(u(k), s[k]); gl.uniform1i(u('uShapes'), s.uShapes ? 1 : 0);
        if (n) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (n + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); } gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(Q); gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform4f(part, w / canvas.width, h / canvas.height, (w - .5) / canvas.width, (h - .5) / canvas.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
  }
  return { create };
})();
