// Draws the picture lit by a flashlight. The light has a real position in the 3D scene: it fades with distance and with
// the angle it strikes at, near things throw shadows on what's behind them, and a little light bounces back.
window.Beam = (() => {
  const VS = `#version 300 es
in vec2 p; out vec2 uv0; void main(){ uv0=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0,1); }`;
  const FS = `#version 300 es
precision highp float; in vec2 uv0; out vec4 o; vec2 uv;
uniform sampler2D uPhoto,uMap,uName; uniform vec2 uSpan,uSize; uniform vec3 uL,uDir,uHit,uHitN,uHitC; uniform vec3 uJ; uniform float uWide,uPower,uRoom,uHaze,uGrain,uTone; uniform bool uShapes;
vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec3 spot(vec2 u,float z){ return vec3((u.x-.5)*uSpan.x*z,(.5-u.y)*uSpan.y*z,z); }
vec2 seen(vec3 p){ return vec2(p.x/p.z/uSpan.x+.5,.5-p.y/p.z/uSpan.y); }
// a flashlight's pattern: bright centre, even middle, faint ring, soft edge
float cone(vec3 p){ vec3 d=p-uL; float l=length(d), a=acos(clamp(dot(d/l,uDir),-1.,1.))/uWide;
  float s=1.25*exp(-a*a*8.)+.85*(1.-smoothstep(.8,1.02,a))+.12*exp(-pow((a-.84)*16.,2.))+.05*exp(-a*a*.55); return s*(1.+.025*sin(a*31.))/(.12+l*l); }
float shadow(vec3 P,vec3 N,float j){ vec3 A=P+N*.012*P.z; float s=1.;
  for(int i=0;i<56;i++){ float t=(float(i)+.35+j)/56.; t*=t; vec3 p=mix(A,uL,t); if(p.z<.12) break; vec2 u=seen(p); vec2 off=max(abs(u-.5)-.5,0.); float in_=1.-smoothstep(.05,.45,max(off.x,off.y)); if(in_<=0.) break; // things cut off by the frame go on a little beyond it
    float g=p.z-1./textureLod(uMap,u,0.).x; s=min(s,1.-smoothstep(.012,.03+.3*t,g)*(1.-smoothstep(.55,.95,g))*in_); if(s<.01) break; }
  return s; }
float tick(float v){ float w=fwidth(v)*1.1; float f=abs(fract(v-.5)-.5); return 1.-smoothstep(0.,w,f); }
void main(){
  uv=uv0+uJ.xy; vec4 m=texture(uMap,uv); vec3 N=normalize(m.yzw), P=spot(uv,1./m.x), W=normalize(-P); vec3 c=lin(texture(uPhoto,uv).rgb); vec4 k=texture(uName,uv); float solid=smoothstep(.3,.7,k.a);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uJ.z);
  // fine relief: small dark-light changes in the picture become small bumps
  vec2 e=1.4/uSize; float gx=lum(texture(uPhoto,uv+vec2(e.x,0)).rgb)-lum(texture(uPhoto,uv-vec2(e.x,0)).rgb), gy=lum(texture(uPhoto,uv+vec2(0,e.y)).rgb)-lum(texture(uPhoto,uv-vec2(0,e.y)).rgb);
  vec2 g=clamp(vec2(gx,-gy),-.25,.25)*uGrain; vec3 B=normalize(N-vec3(g,0)+N*dot(vec3(g,0),N));
  // even out light that was already in the photo, so the flashlight decides what is bright
  float bl=lum(lin(textureLod(uPhoto,uv,6.5).rgb)); vec3 alb=c*mix(1.,clamp(uTone/(bl+.02),.6,2.6),.55);
  if(uShapes){ alb=lin(k.rgb)*.8; float ln=solid*max(max(tick(P.x*3.)*(1.-abs(N.x)),tick(P.y*3.)*(1.-abs(N.y))),tick(P.z*3.)*(1.-abs(N.z))); alb=mix(alb,alb*.35,ln*.8); B=N; c=alb*(.55+.45*max(0.,dot(N,normalize(vec3(-.4,.8,-.6))))); }
  vec3 d=uL-P; float l=length(d); d/=l; float nl=dot(B,d), face=solid*smoothstep(-.04,.12,dot(N,d));
  float lit=cone(P)*uPower, s=lit>.002&&face>0.?shadow(P,N,j):0.; vec3 warm=vec3(1.,.93,.8);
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
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P)); return P; }, P = prog(FS), Q = prog(SHOW);
    gl.useProgram(Q); const part = gl.getUniformLocation(Q, 'uPart'); gl.uniform1i(gl.getUniformLocation(Q, 'uSum'), 3); gl.useProgram(P);
    const u = n => gl.getUniformLocation(P, n), at = 0; gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const tex = ['uPhoto', 'uMap', 'uName'].map((n, i) => { const t = gl.createTexture(); gl.uniform1i(u(n), i); return t; });
    const put = (i, min, mag, up) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); up(); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE); let ready = false;
    // several slightly shifted passes are averaged while the light rests, which smooths edges and shadows
    const sum = gl.createTexture(), fb = gl.createFramebuffer(); let sw = 0, sh = 0;
    function sheet() { if (sw === canvas.width && sh === canvas.height) return false; sw = canvas.width; sh = canvas.height; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, sum); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, sw, sh, 0, gl.RGBA, gl.HALF_FLOAT, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0); return true; }
    const spread = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    const hue = i => { const h = (i * .381966 + .07) % 1, f = n => { const k = (n + h * 12) % 12; return .6 - .19 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)].map(v => Math.round(v * 255)); };
    return {
      gl, max, hue,
      load(photo, map) {
        const L = gl.LINEAR; put(0, gl.LINEAR_MIPMAP_LINEAR, L, () => { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, photo); gl.generateMipmap(gl.TEXTURE_2D); });
        put(1, L, L, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, map.W, map.H, 0, gl.RGBA, gl.FLOAT, map.data));
        const c = new Uint8Array(map.W * map.H * 4), seen = {}; map.label.forEach((l, i) => { const k = seen[l] ||= l === 98 ? [38, 44, 58] : l === 99 ? [150, 146, 140] : hue(l < 99 ? l : l - 100 + map.planes.length); c[i * 4] = k[0]; c[i * 4 + 1] = k[1]; c[i * 4 + 2] = k[2]; c[i * 4 + 3] = l === 98 ? 0 : 255; });
        put(2, L, L, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, map.W, map.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, c));
        gl.useProgram(P); gl.uniform2f(u('uSpan'), map.ax, map.ay); ready = true;
      },
      // n: how many passes are already in the picture
      // fine: below 1 draws fewer pixels, for speed
      draw(s, n = 0, fine = 1) {
        if (!ready) return; if (sheet()) n = 0; gl.useProgram(P); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.uniform3f(u('uJ'), n ? (spread(n, 2) - .5) / canvas.width : 0, n ? (spread(n, 3) - .5) / canvas.height : 0, spread(n, 5)); const w = Math.round(canvas.width * fine), h = Math.round(canvas.height * fine); gl.viewport(0, 0, w, h); gl.uniform2f(u('uSize'), Math.min(canvas.width, 1600), Math.min(canvas.height, 1600));
        for (const k of ['uL', 'uDir', 'uHit', 'uHitN', 'uHitC']) gl.uniform3fv(u(k), s[k]); for (const k of ['uWide', 'uPower', 'uRoom', 'uHaze', 'uGrain', 'uTone']) gl.uniform1f(u(k), s[k]); gl.uniform1i(u('uShapes'), s.uShapes ? 1 : 0);
        if (n) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (n + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); } gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(Q); gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform4f(part, w / canvas.width, h / canvas.height, (w - .5) / canvas.width, (h - .5) / canvas.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
  }
  return { create };
})();
