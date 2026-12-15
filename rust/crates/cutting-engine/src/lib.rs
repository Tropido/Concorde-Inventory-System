//! Exact geometric damage-vs-rectangle intersection verification and smallest-first offcut matching
//! (Roadmap V2 §6: server/engine validation and offcut utilization).

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub l: f64,
    pub w: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OffcutCandidate {
    pub id: u32,
    pub length_mm: u32,
    pub width_mm: u32,
    pub thickness_mm: u32,
}

/// Squared Euclidean distance from point `p` to closed axis-aligned rectangle `r`.
pub fn point_rect_dist_sq(p: Point, r: Rect) -> f64 {
    let dx = if p.x < r.x {
        r.x - p.x
    } else if p.x > r.x + r.l {
        p.x - (r.x + r.l)
    } else {
        0.0
    };
    let dy = if p.y < r.y {
        r.y - p.y
    } else if p.y > r.y + r.w {
        p.y - (r.y + r.w)
    } else {
        0.0
    };
    dx * dx + dy * dy
}

fn orient(a: Point, b: Point, c: Point) -> f64 {
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

fn on_segment(a: Point, b: Point, p: Point) -> bool {
    p.x >= a.x.min(b.x) - 1e-9
        && p.x <= a.x.max(b.x) + 1e-9
        && p.y >= a.y.min(b.y) - 1e-9
        && p.y <= a.y.max(b.y) + 1e-9
}

fn segments_intersect(a: Point, b: Point, c: Point, d: Point) -> bool {
    let o1 = orient(a, b, c);
    let o2 = orient(a, b, d);
    let o3 = orient(c, d, a);
    let o4 = orient(c, d, b);
    if (o1 > 0.0 && o2 < 0.0 || o1 < 0.0 && o2 > 0.0)
        && (o3 > 0.0 && o4 < 0.0 || o3 < 0.0 && o4 > 0.0)
    {
        return true;
    }
    (o1.abs() < 1e-9 && on_segment(a, b, c))
        || (o2.abs() < 1e-9 && on_segment(a, b, d))
        || (o3.abs() < 1e-9 && on_segment(c, d, a))
        || (o4.abs() < 1e-9 && on_segment(c, d, b))
}

fn point_segment_dist_sq(p: Point, a: Point, b: Point) -> f64 {
    let vx = b.x - a.x;
    let vy = b.y - a.y;
    let len_sq = vx * vx + vy * vy;
    if len_sq <= 1e-12 {
        return (p.x - a.x).powi(2) + (p.y - a.y).powi(2);
    }
    let t = (((p.x - a.x) * vx + (p.y - a.y) * vy) / len_sq).clamp(0.0, 1.0);
    let proj_x = a.x + t * vx;
    let proj_y = a.y + t * vy;
    (p.x - proj_x).powi(2) + (p.y - proj_y).powi(2)
}

/// Checks if a damage polyline stroke with safety margin `margin` intersects or touches rectangle `r`.
pub fn polyline_touches_rect(pts: &[Point], margin: f64, r: Rect) -> bool {
    if pts.is_empty() {
        return false;
    }
    let m = margin.max(0.0);
    let m2 = m * m;
    let corners = [
        Point { x: r.x, y: r.y },
        Point {
            x: r.x + r.l,
            y: r.y,
        },
        Point {
            x: r.x + r.l,
            y: r.y + r.w,
        },
        Point {
            x: r.x,
            y: r.y + r.w,
        },
    ];
    let edges = [
        (corners[0], corners[1]),
        (corners[1], corners[2]),
        (corners[2], corners[3]),
        (corners[3], corners[0]),
    ];

    if pts.len() == 1 {
        return point_rect_dist_sq(pts[0], r) <= m2;
    }

    for seg in pts.windows(2) {
        let (a, b) = (seg[0], seg[1]);
        if point_rect_dist_sq(a, r) <= m2 || point_rect_dist_sq(b, r) <= m2 {
            return true;
        }
        for &(c, d) in &edges {
            if segments_intersect(a, b, c, d) {
                return true;
            }
        }
        for &corner in &corners {
            if point_segment_dist_sq(corner, a, b) <= m2 {
                return true;
            }
        }
    }
    false
}

/// Matches stored material pieces/offcuts that fit `(min_l, min_w)` (rotation allowed)
/// and optional `req_thickness`, returning matching IDs sorted smallest area first (minimum waste).
pub fn match_offcuts(
    candidates: &[OffcutCandidate],
    min_l: u32,
    min_w: u32,
    req_thickness: Option<u32>,
) -> Vec<u32> {
    let want_long = min_l.max(min_w);
    let want_short = min_l.min(min_w);
    let mut hits: Vec<(u64, u32)> = candidates
        .iter()
        .filter(|c| {
            if let Some(t) = req_thickness
                && c.thickness_mm != t
            {
                return false;
            }
            let c_long = c.length_mm.max(c.width_mm);
            let c_short = c.length_mm.min(c.width_mm);
            c_long >= want_long && c_short >= want_short
        })
        .map(|c| (u64::from(c.length_mm) * u64::from(c.width_mm), c.id))
        .collect();
    hits.sort_unstable();
    hits.into_iter().map(|(_, id)| id).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_crack_crossing_or_passing_within_margin() {
        let r = Rect {
            x: 100.0,
            y: 100.0,
            l: 400.0,
            w: 300.0,
        };
        let crossing = [
            Point { x: 0.0, y: 200.0 },
            Point {
                x: 600.0,
                y: 250.0,
            },
        ];
        assert!(polyline_touches_rect(&crossing, 0.0, r));

        let near = [
            Point { x: 50.0, y: 85.0 },
            Point { x: 550.0, y: 85.0 },
        ];
        assert!(polyline_touches_rect(&near, 20.0, r));
        assert!(!polyline_touches_rect(&near, 10.0, r));
    }

    #[test]
    fn matches_offcuts_smallest_first_with_rotation() {
        let items = [
            OffcutCandidate {
                id: 1,
                length_mm: 1200,
                width_mm: 800,
                thickness_mm: 5,
            },
            OffcutCandidate {
                id: 2,
                length_mm: 420,
                width_mm: 520,
                thickness_mm: 5,
            }, // rotated fits 500x400
            OffcutCandidate {
                id: 3,
                length_mm: 500,
                width_mm: 400,
                thickness_mm: 8,
            }, // wrong thickness
            OffcutCandidate {
                id: 4,
                length_mm: 490,
                width_mm: 400,
                thickness_mm: 5,
            }, // too short
        ];
        assert_eq!(match_offcuts(&items, 500, 400, Some(5)), vec![2, 1]);
    }
}
