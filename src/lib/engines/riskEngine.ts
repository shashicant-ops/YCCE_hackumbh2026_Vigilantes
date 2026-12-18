import { DatabaseSync } from "node:sqlite";
import { logAudit, withTransaction } from "@/lib/db";

export interface RiskEvaluationMetrics {
  totalEvaluated: number;
  flaggedAtRisk: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  calculationVersion: string;
}

export interface TriggeredSignal {
  signal: string;
  observed: number;
  threshold: number;
  weight: number;
}

export function evaluateEarlyWarningRisk(
  db: DatabaseSync,
  actorUserId: string | null = "usr_admin_1",
  actorRole = "admin"
): RiskEvaluationMetrics {
  return withTransaction(db, () => {
    const rules = db
      .prepare("SELECT * FROM risk_rules WHERE is_active = 1")
      .all() as Array<{
      id: string;
      name: string;
      signal_key: string;
      threshold: number;
      weight: number;
      version: string;
    }>;

    const version = rules[0]?.version ?? "v1.0.0";

    const students = db
      .prepare(
        `SELECT s.student_id, s.user_id, s.attendance_pct, s.cgpa, s.previous_cgpa, s.active_backlogs,
                u.full_name,
                COALESCE(AVG(m.mse1 - m.mse2), 0) as avg_internal_decline
         FROM students s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN marks m ON m.student_id = s.student_id
         GROUP BY s.student_id`
      )
      .all() as Array<{
      student_id: string;
      user_id: string;
      attendance_pct: number;
      cgpa: number;
      previous_cgpa: number;
      active_backlogs: number;
      full_name: string;
      avg_internal_decline: number;
    }>;

    // Clear previous computed flags for current snapshot and re-insert
    db.prepare("DELETE FROM risk_flags").run();

    const insertFlag = db.prepare(
      `INSERT INTO risk_flags (student_id, risk_level, risk_score, is_at_risk, triggering_signals_json, calculation_version)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    const insertNotif = db.prepare(
      `INSERT OR IGNORE INTO notifications (id, user_id, title, message, notif_type)
       VALUES (?, ?, ?, ?, 'risk_alert')`
    );

    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;
    let flaggedAtRisk = 0;

    for (const stu of students) {
      let score = 0;
      const signals: TriggeredSignal[] = [];

      for (const rule of rules) {
        if (rule.signal_key === "attendance_pct" && stu.attendance_pct < rule.threshold) {
          score += rule.weight;
          signals.push({
            signal: "Attendance Below Threshold",
            observed: Number(stu.attendance_pct.toFixed(1)),
            threshold: rule.threshold,
            weight: rule.weight,
          });
        } else if (rule.signal_key === "internal_decline" && stu.avg_internal_decline >= rule.threshold) {
          score += rule.weight;
          signals.push({
            signal: "Internal Marks Decline (MSE1 -> MSE2)",
            observed: Number(stu.avg_internal_decline.toFixed(1)),
            threshold: rule.threshold,
            weight: rule.weight,
          });
        } else if (rule.signal_key === "cgpa_trend" && stu.previous_cgpa - stu.cgpa >= rule.threshold) {
          score += rule.weight;
          signals.push({
            signal: "CGPA Downward Trend",
            observed: Number((stu.previous_cgpa - stu.cgpa).toFixed(2)),
            threshold: rule.threshold,
            weight: rule.weight,
          });
        } else if (rule.signal_key === "active_backlogs" && stu.active_backlogs >= rule.threshold) {
          score += rule.weight;
          signals.push({
            signal: "Active Backlogs",
            observed: stu.active_backlogs,
            threshold: rule.threshold,
            weight: rule.weight,
          });
        }
      }

      score = Number(score.toFixed(2));
      const isAtRisk = score >= 0.45 ? 1 : 0;
      const riskLevel =
        score >= 0.75 ? "CRITICAL" : score >= 0.45 ? "HIGH" : score >= 0.25 ? "MEDIUM" : "LOW";

      if (isAtRisk === 1) {
        flaggedAtRisk++;
        insertNotif.run(
          `risk_${stu.student_id}`,
          stu.user_id,
          `Early Warning Risk Alert (${riskLevel})`,
          `Your academic risk score is ${(score * 100).toFixed(0)}%. Please connect with your mentor for an action plan.`
        );
      }

      insertFlag.run(
        stu.student_id,
        riskLevel,
        score,
        isAtRisk,
        JSON.stringify(signals),
        version
      );

      const gt = db
        .prepare("SELECT true_at_risk FROM ground_truth_labels WHERE student_id = ?")
        .get(stu.student_id) as { true_at_risk: number } | undefined;

      if (gt) {
        if (isAtRisk === 1 && gt.true_at_risk === 1) tp++;
        else if (isAtRisk === 1 && gt.true_at_risk === 0) fp++;
        else if (isAtRisk === 0 && gt.true_at_risk === 0) tn++;
        else if (isAtRisk === 0 && gt.true_at_risk === 1) fn++;
      }
    }

    const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : 1;
    const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : 1;
    const f1 = precision + recall > 0 ? Number(((2 * precision * recall) / (precision + recall)).toFixed(4)) : 0;
    const total = tp + fp + tn + fn;
    const accuracy = total > 0 ? Number(((tp + tn) / total).toFixed(4)) : 1;

    logAudit(db, {
      actorUserId,
      actorRole,
      action: "RUN_RISK_ENGINE",
      resourceType: "risk_flags",
      details: { totalEvaluated: students.length, flaggedAtRisk, precision, recall, f1, accuracy },
    });

    return {
      totalEvaluated: students.length,
      flaggedAtRisk,
      truePositives: tp,
      falsePositives: fp,
      trueNegatives: tn,
      falseNegatives: fn,
      precision,
      recall,
      f1,
      accuracy,
      calculationVersion: version,
    };
  });
}
