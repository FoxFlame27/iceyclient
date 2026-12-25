package com.iceymod.screen;

import com.iceymod.compat.Gfx;
import net.minecraft.resources.Identifier;
import org.joml.Matrix3x2f;

/**
 * A player figure drawn straight from a skin picture, in 3D, with nothing
 * but flat textured quads.
 *
 * Seen without perspective, every face of a box is a parallelogram, and a
 * parallelogram is exactly what a 2D transform makes of a rectangle. So
 * each visible face is one ordinary GUI blit of its part of the skin, put
 * in place by a matrix. That needs no entity, no world and no model class,
 * so it is the same code on every game version, and any number of figures
 * can be on screen at once.
 */
final class Doll {
    private Doll() {}

    /** How the figure stands. Angles in radians. */
    static final class Pose {
        float yaw;                  // body turned to the viewer's right when positive
        float pitch = 0.16f;        // seen a little from above
        float headYaw, headPitch;   // relative to the body; pitch down when positive
        float rArmX, lArmX;         // arm swung back when positive
        float rArmZ, lArmZ;         // arm lifted sideways (right arm: negative lifts it)
        float rLegX, lLegX;
        com.iceymod.emote.Emotes.Emote emote;     // when set, it moves head, arms, legs and body instead of the angles above
        float emoteT;
    }

    private static float[] rx(float a) { float c = (float) Math.cos(a), s = (float) Math.sin(a); return new float[] { 1, 0, 0, 0, c, -s, 0, s, c }; }
    private static float[] ry(float a) { float c = (float) Math.cos(a), s = (float) Math.sin(a); return new float[] { c, 0, s, 0, 1, 0, -s, 0, c }; }
    private static float[] rz(float a) { float c = (float) Math.cos(a), s = (float) Math.sin(a); return new float[] { c, -s, 0, s, c, 0, 0, 0, 1 }; }
    private static final float[] ID = { 1, 0, 0, 0, 1, 0, 0, 0, 1 };

    private static float[] mul(float[] a, float[] b) {
        float[] m = new float[9];
        for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++)
            m[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
        return m;
    }
    private static float[] ap(float[] m, float x, float y, float z) {
        return new float[] { m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z };
    }

    /** One box of the body: where it hangs, how big it is, where its picture is in the skin. */
    private static final class Part {
        float px, py, pz;           // pivot
        float ox, oy, oz;           // middle of the box, from the pivot
        float hx, hy, hz;           // half sizes
        int w, h, d;                // size in skin pixels
        int u, v;                   // base layer
        int ou, ov;                 // outer layer, -1 for none
        float inflate;              // how far the outer layer stands off
        float[] rot = ID;
        boolean mirror;             // old 64x32 skins: the left limbs are the right ones mirrored
        float depth;
        float[] m, o;
        Identifier tex;             // null: the skin
    }

    private static Part part(float px, float py, float pz, float ox, float oy, float oz, int w, int h, int d, int u, int v, int ou, int ov, float inflate) {
        Part p = new Part();
        p.px = px; p.py = py; p.pz = pz; p.ox = ox; p.oy = oy; p.oz = oz;
        p.w = w; p.h = h; p.d = d; p.hx = w / 2f; p.hy = h / 2f; p.hz = d / 2f;
        p.u = u; p.v = v; p.ou = ou; p.ov = ov; p.inflate = inflate;
        return p;
    }

    /**
     * @param fx,fy  where the feet are (the middle between them)
     * @param height how tall the figure is on screen, feet to top of the head
     * @param tint   ARGB the whole figure is multiplied by (alpha fades it)
     */
    static void draw(Gfx g, Identifier skin, int texH, boolean slim, float fx, float fy, float height, Pose p, int tint) {
        draw(g, skin, texH, slim, fx, fy, height, p, tint, null, null);
    }

    /** One box on the way to the screen: its middle and its three half edges as the viewer sees them, and how to draw it. */
    private static final class Solid {
        final float[] c, ex, ey, ez;
        final boolean worn;
        /** A see-through box: what is inside it is drawn first and shines through. */
        boolean glassy;
        final Runnable draw;
        float x0 = 1e9f, y0 = 1e9f, x1 = -1e9f, y1 = -1e9f;
        int behind;
        final java.util.List<Solid> front = new java.util.ArrayList<>();
        boolean done;
        Solid(float[] c, float[] ex, float[] ey, float[] ez, boolean worn, Runnable draw) {
            this.c = c; this.ex = ex; this.ey = ey; this.ez = ez; this.worn = worn; this.draw = draw;
            float rx = Math.abs(ex[0]) + Math.abs(ey[0]) + Math.abs(ez[0]), ry = Math.abs(ex[1]) + Math.abs(ey[1]) + Math.abs(ez[1]);
            x0 = c[0] - rx; x1 = c[0] + rx; y0 = c[1] - ry; y1 = c[1] + ry;
        }
        float volume() { return len(ex) * len(ey) * len(ez); }
        boolean holds(float[] p) {
            for (float[] e : new float[][] { ex, ey, ez }) {
                float l = len(e);
                if (Math.abs((p[0] - c[0]) * e[0] + (p[1] - c[1]) * e[1] + (p[2] - c[2]) * e[2]) > l * l) return false;
            }
            return true;
        }
    }
    private static float len(float[] v) { return (float) Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); }

    /** 1 when b lies in front of a, -1 when behind, 0 when it does not matter: found from a side of either box with the other beyond it. */
    private static int order(Solid a, Solid b) {
        if (a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0) return 0;
        float best = -0.4f; int res = 2;
        for (int w = 0; w < 2; w++) {
            Solid s = w == 0 ? a : b, o = w == 0 ? b : a;
            for (int k = 0; k < 3; k++) {
                float[] e = k == 0 ? s.ex : k == 1 ? s.ey : s.ez;
                float l = len(e);
                if (l < 1e-5f) continue;
                float nx = e[0] / l, ny = e[1] / l, nz = e[2] / l;
                float d = (o.c[0] - s.c[0]) * nx + (o.c[1] - s.c[1]) * ny + (o.c[2] - s.c[2]) * nz;
                float r = Math.abs(o.ex[0] * nx + o.ex[1] * ny + o.ex[2] * nz) + Math.abs(o.ey[0] * nx + o.ey[1] * ny + o.ey[2] * nz) + Math.abs(o.ez[0] * nx + o.ez[1] * ny + o.ez[2] * nz);
                float gap = Math.abs(d) - r - l;
                if (gap <= best) continue;
                best = gap;
                float z = d > 0 ? nz : -nz;
                res = Math.abs(z) < 0.004f ? 0 : (z > 0) == (w == 0) ? 1 : -1;
            }
        }
        if (res != 2) return res;
        // They cut into each other: what is worn lies over the body where it comes out at the front, a shell over what is inside it.
        if (a.worn != b.worn) return comesForward(a.worn ? b : a, a.worn ? a : b) == b.worn ? 1 : -1;
        boolean ab = a.holds(b.c), ba = b.holds(a.c);
        if (ab || ba) {
            boolean aBig = a.volume() > b.volume();
            Solid big = aBig ? a : b, small = aBig ? b : a;
            boolean smallInFront = !big.glassy && comesForward(big, small);
            return smallInFront == aBig ? 1 : -1;
        }
        return b.c[2] > a.c[2] ? 1 : -1;
    }

    /**
     * Two boxes cut into each other: whether {@code set} (an eye in a face,
     * a hat on a head, the middle of the wings in the back) comes out of
     * {@code in} mostly towards the viewer. Then it goes on top, else it is
     * hidden. Always putting it below hid the faces of pets; always putting
     * it on top showed what sits on the back through the chest.
     */
    private static boolean comesForward(Solid in, Solid set) {
        float near = 0f, away = 0f;
        for (int k = 0; k < 3; k++) {
            float[] e = k == 0 ? in.ex : k == 1 ? in.ey : in.ez;
            float l = len(e);
            if (l < 1e-5f) continue;
            float nx = e[0] / l, ny = e[1] / l, nz = e[2] / l;
            float d = (set.c[0] - in.c[0]) * nx + (set.c[1] - in.c[1]) * ny + (set.c[2] - in.c[2]) * nz;
            float r = Math.abs(set.ex[0] * nx + set.ex[1] * ny + set.ex[2] * nz) + Math.abs(set.ey[0] * nx + set.ey[1] * ny + set.ey[2] * nz) + Math.abs(set.ez[0] * nx + set.ez[1] * ny + set.ez[2] * nz);
            for (int s = -1; s <= 1; s += 2) {
                float out = s * d + r - l;
                if (s * nz > 0.02f) near = Math.max(near, out); else if (s * nz < -0.02f) away = Math.max(away, out);
            }
        }
        return near > 0.01f && near >= away - 0.05f;
    }

    private static void inOrder(java.util.List<Solid> all) {
        for (int i = 0; i < all.size(); i++) for (int j = i + 1; j < all.size(); j++) {
            Solid a = all.get(i), b = all.get(j);
            int o = order(a, b);
            if (o > 0) { a.front.add(b); b.behind++; } else if (o < 0) { b.front.add(a); a.behind++; }
        }
        for (int n = 0; n < all.size(); n++) {
            Solid next = null;
            for (Solid q : all) if (!q.done && (next == null || ((q.behind == 0) != (next.behind == 0) ? q.behind == 0 : q.c[2] < next.c[2]))) next = q;
            next.done = true;
            for (Solid f : next.front) f.behind--;
            next.draw.run();
        }
    }

    /** The boxes of a hat, wings or a pet, hung on the figure. */
    private static void worn(Gfx g, java.util.List<Solid> out, com.iceymod.cosmetics.CosmeticModels.Model m, org.joml.Matrix4f base, float t, float fx, float fy, float unit, int tint) {
        org.joml.Matrix4f[] pose = com.iceymod.cosmetics.CosmeticRenderer.pose(m, base, t, 0f);
        for (int i = 0; i < pose.length; i++) {
            if (pose[i] == null) continue;
            org.joml.Matrix4f at = pose[i];
            var part = m.parts[i];
            int col = part.alpha < 0 ? tint : (Math.round((tint >>> 24) * part.alpha) << 24) | (tint & 0xFFFFFF);
            for (var b : part.boxes) {
                float[] q = b.p;
                org.joml.Vector3f c = at.transformPosition(new org.joml.Vector3f(q[0] + q[3] / 2, q[1] + q[4] / 2, q[2] + q[5] / 2));
                float[][] e = new float[3][];
                for (int k = 0; k < 3; k++) {
                    org.joml.Vector3f v = at.transformDirection(new org.joml.Vector3f(k == 0 ? q[3] / 2 : 0, k == 1 ? q[4] / 2 : 0, k == 2 ? q[5] / 2 : 0));
                    e[k] = new float[] { v.x, v.y, v.z };
                }
                Solid box = new Solid(new float[] { c.x, c.y, c.z }, e[0], e[1], e[2], true, () -> wornBox(g, m, b, at, fx, fy, unit, col));
                box.glassy = part.alpha >= 0;
                out.add(box);
            }
        }
    }

    private static void wornBox(Gfx g, com.iceymod.cosmetics.CosmeticModels.Model m, com.iceymod.cosmetics.CosmeticModels.Box b, org.joml.Matrix4f at, float fx, float fy, float unit, int tint) {
        for (int f = 0; f < 6; f++) {
            int[] uv = b.uv[f];
            if (uv == null || (b.cut[f] != null && b.cut[f].length == 0)) continue;
            float[] nn = com.iceymod.cosmetics.CosmeticRenderer.NORMALS[f];
            org.joml.Vector3f n = at.transformDirection(new org.joml.Vector3f(nn[0], nn[1], nn[2])).normalize();
            boolean sheet = f == 4 && b.uv[5] == null;          // a flat sheet is seen from both sides
            if (n.z <= 0.02f && !(sheet && n.z < -0.02f)) continue;
            boolean back = n.z < 0;
            int[][] k = com.iceymod.cosmetics.CosmeticRenderer.CORNERS[f];
            org.joml.Vector3f[] p = new org.joml.Vector3f[3];
            for (int i = 0; i < 3; i++) {
                int[] c = k[i == 0 ? (back ? 2 : 3) : i == 1 ? (back ? 3 : 2) : back ? 1 : 0];          // top left, top right, bottom left as the viewer sees them
                p[i] = at.transformPosition(new org.joml.Vector3f(b.p[0] + c[0] * b.p[3], b.p[1] + c[1] * b.p[4], b.p[2] + c[2] * b.p[5]));
            }
            float lit = b.glow ? 1f : Math.min(1f, 0.62f + 0.30f * Math.max(0f, n.x * -0.35f + n.y * 0.35f + Math.abs(n.z) * 0.87f) + 0.10f * Math.max(0f, n.y));
            g.pose().pushMatrix();
            try {
                g.pose().mul(new Matrix3x2f((p[1].x - p[0].x) * unit / uv[2], -(p[1].y - p[0].y) * unit / uv[2], (p[2].x - p[0].x) * unit / uv[3], -(p[2].y - p[0].y) * unit / uv[3],
                        fx + p[0].x * unit, fy - p[0].y * unit));
                if (b.cut[f] != null) {
                    // In 64ths of a pixel: the edges of the pieces lie anywhere.
                    g.pose().scale(1f / 64f, 1f / 64f);
                    for (float[] c : b.cut[f]) {
                        int x0 = Math.round(c[0] * uv[2] * 64f), y0 = Math.round(c[1] * uv[3] * 64f), x1 = Math.round(c[2] * uv[2] * 64f), y1 = Math.round(c[3] * uv[3] * 64f);
                        g.blit(m.texture, x0, y0, uv[0] * 64f + x0, uv[1] * 64f + y0, x1 - x0, y1 - y0, m.tw * 64, m.th * 64, shade(tint, lit));
                    }
                } else if (back) g.blitMirrored(m.texture, 0, 0, (float) uv[0], (float) uv[1], uv[2], uv[3], m.tw, m.th, shade(tint, lit));
                else g.blit(m.texture, 0, 0, (float) uv[0], (float) uv[1], uv[2], uv[3], m.tw, m.th, shade(tint, lit));
            } finally { g.pose().popMatrix(); }
        }
    }

    /**
     * The same with cosmetics on.
     * @param wear what is worn, or null
     * @param cape the picture of the worn cape, or null
     */
    static void draw(Gfx g, Identifier skin, int texH, boolean slim, float fx, float fy, float height, Pose p, int tint, com.iceymod.cosmetics.CosmeticState.Wear wear, Identifier cape) {
        if (skin == null || height < 4) return;
        boolean old = texH < 64;
        int tH = old ? 32 : 64;
        float unit = height / 32f;
        int aw = slim && !old ? 3 : 4;
        float ax = slim && !old ? 5.5f : 6f;

        Part head = part(0, 24, 0, 0, 4, 0, 8, 8, 8, 0, 0, 32, 0, 0.5f);
        head.rot = mul(ry(p.headYaw), rx(p.headPitch));
        Part body = part(0, 24, 0, 0, -6, 0, 8, 12, 4, 16, 16, old ? -1 : 16, 32, 0.25f);
        Part rArm = part(-5, 22, 0, -(ax - 5), -4, 0, aw, 12, 4, 40, 16, old ? -1 : 40, 32, 0.25f);
        rArm.rot = mul(rx(p.rArmX), rz(p.rArmZ));
        Part lArm = old ? part(5, 22, 0, ax - 5, -4, 0, aw, 12, 4, 40, 16, -1, 0, 0.25f)
                        : part(5, 22, 0, ax - 5, -4, 0, aw, 12, 4, 32, 48, 48, 48, 0.25f);
        lArm.mirror = old;
        lArm.rot = mul(rx(p.lArmX), rz(p.lArmZ));
        Part rLeg = part(-2, 12, 0, 0, -6, 0, 4, 12, 4, 0, 16, old ? -1 : 0, 32, 0.25f);
        rLeg.rot = rx(p.rLegX);
        Part lLeg = old ? part(2, 12, 0, 0, -6, 0, 4, 12, 4, 0, 16, -1, 0, 0.25f)
                        : part(2, 12, 0, 0, -6, 0, 4, 12, 4, 16, 48, 0, 48, 0.25f);
        lLeg.mirror = old;
        lLeg.rot = rx(p.lLegX);

        float[] view = mul(rx(p.pitch), ry(p.yaw));
        Part[] parts = { head, body, rArm, lArm, rLeg, lLeg };
        com.iceymod.emote.Emotes.Part[] em = p.emote == null ? null : com.iceymod.emote.Emotes.parts(p.emote, p.emoteT);
        if (em != null) for (int i = 0; i < 6; i++) {
            parts[i].px = em[i].p[0]; parts[i].py = 24 + em[i].p[1]; parts[i].pz = em[i].p[2];
            parts[i].rot = em[i].r;
        }
        float t = (System.currentTimeMillis() % 3_600_000L) / 1000f;
        if (cape != null) {
            Part c = part(0, 24, -2.1f, 0, -8, 0.5f, 10, 16, 1, 0, 0, -1, 0, 0f);
            c.rot = mul(rx(0.13f + 0.03f * (float) Math.sin(t * 1.3f)), ry((float) Math.PI));
            c.tex = cape;
            if (em != null) {
                float[] o = ap(em[1].r, 0, 0, -2.1f);
                c.px = body.px + o[0]; c.py = body.py + o[1]; c.pz = body.pz + o[2];
                c.rot = mul(em[1].r, c.rot);
            }
            parts = java.util.Arrays.copyOf(parts, 7);
            parts[6] = c;
        }
        for (Part q : parts) {
            q.m = mul(view, q.rot);
            float[] c = ap(q.rot, q.ox, q.oy, q.oz);
            q.o = ap(view, q.px + c[0], q.py + c[1], q.pz + c[2]);
            q.depth = q.o[2];
        }
        if (wear != null || cape != null || em != null) {
            java.util.List<Solid> all = new java.util.ArrayList<>();
            for (Part q : parts) all.add(new Solid(q.o, ap(q.m, q.hx, 0, 0), ap(q.m, 0, q.hy, 0), ap(q.m, 0, 0, q.hz), false, () -> {
                box(g, q.tex != null ? q.tex : skin, q.tex != null ? 32 : tH, q, 0f, q.u, q.v, fx, fy, unit, tint);
                if (q.ou >= 0) box(g, skin, tH, q, q.inflate, q.ou, q.ov, fx, fy, unit, tint);
            }));
            org.joml.Matrix4f neck = new org.joml.Matrix4f().rotateX(p.pitch).rotateY(p.yaw).translate(0f, 24f, 0f);
            if (wear != null) for (String slot : new String[] { "hat", "wings", "pet" }) {
                var m = com.iceymod.cosmetics.CosmeticModels.get(wear.in(slot));
                if (m == null || !m.slot.equals(slot)) continue;
                org.joml.Matrix4f at = new org.joml.Matrix4f(neck);
                // In an emote a hat goes with the head and what is on the back with the body; a pet stays where it is.
                if (em != null && !(slot.equals("pet") && !m.mount.equals("shoulder"))) at.mul(place(em[slot.equals("hat") ? 0 : 1]));
                if (slot.equals("hat")) { if (em == null) at.rotateY(p.headYaw).rotateX(p.headPitch); } else at.mul(com.iceymod.cosmetics.CosmeticRenderer.place(m, t));
                worn(g, all, m, at, t, fx, fy, unit, tint);
            }
            inOrder(all);
            return;
        }
        java.util.Arrays.sort(parts, (a, b) -> Float.compare(a.depth, b.depth));
        for (Part q : parts) {
            box(g, skin, tH, q, 0f, q.u, q.v, fx, fy, unit, tint);
            if (q.ou >= 0) box(g, skin, tH, q, q.inflate, q.ou, q.ov, fx, fy, unit, tint);
        }
    }

    private static org.joml.Matrix4f place(com.iceymod.emote.Emotes.Part q) {
        float[] r = q.r;
        return new org.joml.Matrix4f(r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, q.p[0], q.p[1], q.p[2], 1);
    }

    // Faces: corner the picture starts at, the edge it runs along, the edge it runs down, and the outward direction.
    private static final float[][] FACE = {
        // front
        { -1, 1, 1,   2, 0, 0,   0, -2, 0,   0, 0, 1 },
        // back
        { 1, 1, -1,  -2, 0, 0,   0, -2, 0,   0, 0, -1 },
        // the player's right side
        { -1, 1, -1,  0, 0, 2,   0, -2, 0,  -1, 0, 0 },
        // the player's left side
        { 1, 1, 1,    0, 0, -2,  0, -2, 0,   1, 0, 0 },
        // top
        { -1, 1, -1,  2, 0, 0,   0, 0, 2,    0, 1, 0 },
        // bottom
        { -1, -1, 1,  2, 0, 0,   0, 0, -2,   0, -1, 0 },
    };

    private static void box(Gfx g, Identifier skin, int texH, Part q, float inflate, int u0, int v0, float fx, float fy, float unit, int tint) {
        float hx = q.hx + inflate, hy = q.hy + inflate, hz = q.hz + inflate;
        for (int f = 0; f < 6; f++) {
            float[] F = FACE[f];
            float[] n = ap(q.m, F[9], F[10], F[11]);
            if (n[2] <= 0.02f) continue;                       // faces away
            int tw, th, tu, tv;
            int side = f;
            if (q.mirror && (f == 2 || f == 3)) side = f == 2 ? 3 : 2;
            switch (side) {
                case 0 -> { tu = u0 + q.d; tv = v0 + q.d; tw = q.w; th = q.h; }
                case 1 -> { tu = u0 + q.d + q.w + q.d; tv = v0 + q.d; tw = q.w; th = q.h; }
                case 2 -> { tu = u0; tv = v0 + q.d; tw = q.d; th = q.h; }
                case 3 -> { tu = u0 + q.d + q.w; tv = v0 + q.d; tw = q.d; th = q.h; }
                case 4 -> { tu = u0 + q.d; tv = v0; tw = q.w; th = q.d; }
                default -> { tu = u0 + q.d + q.w; tv = v0; tw = q.w; th = q.d; }
            }
            float sx = F[0] * hx, sy = F[1] * hy, sz = F[2] * hz;
            float ux = F[3] * hx, uy = F[4] * hy, uz = F[5] * hz;
            float vx = F[6] * hx, vy = F[7] * hy, vz = F[8] * hz;
            if (q.mirror) { sx += ux; sy += uy; sz += uz; ux = -ux; uy = -uy; uz = -uz; }
            float[] p0 = ap(q.m, sx, sy, sz), du = ap(q.m, ux, uy, uz), dv = ap(q.m, vx, vy, vz);
            float x0 = fx + (q.o[0] + p0[0]) * unit, y0 = fy - (q.o[1] + p0[1]) * unit;
            // Light from the front left, a little from above; never darker than 62%.
            float lit = 0.62f + 0.30f * Math.max(0f, n[0] * -0.35f + n[1] * 0.35f + n[2] * 0.87f) + 0.10f * Math.max(0f, n[1]);
            int color = shade(tint, Math.min(1f, lit));
            g.pose().pushMatrix();
            try {
                g.pose().mul(new Matrix3x2f(du[0] * unit / tw, -du[1] * unit / tw, dv[0] * unit / th, -dv[1] * unit / th, x0, y0));
                g.blit(skin, 0, 0, (float) tu, (float) tv, tw, th, 64, texH, color);
            } finally {
                g.pose().popMatrix();
            }
        }
    }

    private static int shade(int argb, float k) {
        int a = argb >>> 24, r = (argb >> 16) & 0xFF, gr = (argb >> 8) & 0xFF, b = argb & 0xFF;
        return (a << 24) | (Math.round(r * k) << 16) | (Math.round(gr * k) << 8) | Math.round(b * k);
    }

    /** Just the face (with the hat layer), as a flat square. */
    static void face(Gfx g, Identifier skin, int texH, float x, float y, float size, int tint) {
        if (skin == null) return;
        int tH = texH < 64 ? 32 : 64;
        g.pose().pushMatrix();
        try {
            g.pose().translate(x, y);
            g.pose().scale(size / 8f, size / 8f);
            g.blit(skin, 0, 0, 8f, 8f, 8, 8, 64, tH, tint);
            g.blit(skin, 0, 0, 40f, 8f, 8, 8, 64, tH, tint);
        } finally {
            g.pose().popMatrix();
        }
    }
}
