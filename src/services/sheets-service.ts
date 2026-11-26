import { getReportingWarehouseOverview } from './etl-service.ts';
import { buildGoogleSheetsExportPayload } from './etl-sync-rules.ts';

export async function exportWarehouseToGoogleSheets(googleAccessToken: string, customTitle?: string) {
  const overview = await getReportingWarehouseOverview();
  const title =
    customTitle?.trim() ||
    `PLV SCcured Duty Analytics (${new Date().toISOString().slice(0, 10)})`;

  const payload = buildGoogleSheetsExportPayload({
    title,
    students: overview.topStudents,
    schedules: overview.recentSchedules,
    sectionSummary: overview.sectionBreakdown.map((s) => ({
      section: s.section,
      students: s.students,
      completedSessions: s.completedSessions,
      totalHours: Math.round(s.totalHours * 100) / 100,
    })),
  });

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${googleAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: payload.properties,
      sheets: payload.sheets,
    }),
  });

  const created = (await createRes.json()) as {
    spreadsheetId?: string;
    spreadsheetUrl?: string;
    error?: { message?: string };
  };

  if (!createRes.ok || !created.spreadsheetId) {
    throw new Error(created.error?.message || 'Google Sheets API rejected spreadsheet creation.');
  }

  const spreadsheetId = created.spreadsheetId;

  const valueBatchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${googleAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Section Analytics'!A1", values: payload.ranges.sectionRows },
          { range: "'Student Warehouse'!A1", values: payload.ranges.studentRows },
          { range: "'Schedule Utilization'!A1", values: payload.ranges.scheduleRows },
        ],
      }),
    }
  );

  if (!valueBatchRes.ok) {
    const errBody = await valueBatchRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Failed to populate Google Sheets data ranges.');
  }

  const sectionRowCount = Math.max(2, payload.ranges.sectionRows.length);
  const chartBatchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${googleAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addChart: {
              chart: {
                spec: {
                  title: 'Completed Duty Hours by Section',
                  basicChart: {
                    chartType: 'COLUMN',
                    legendPosition: 'BOTTOM_LEGEND',
                    axis: [
                      { position: 'BOTTOM_AXIS', title: 'Section' },
                      { position: 'LEFT_AXIS', title: 'Total Hours' },
                    ],
                    domains: [
                      {
                        domain: {
                          sourceRange: {
                            sources: [
                              {
                                sheetId: 0,
                                startRowIndex: 0,
                                endRowIndex: sectionRowCount,
                                startColumnIndex: 0,
                                endColumnIndex: 1,
                              },
                            ],
                          },
                        },
                      },
                    ],
                    series: [
                      {
                        series: {
                          sourceRange: {
                            sources: [
                              {
                                sheetId: 0,
                                startRowIndex: 0,
                                endRowIndex: sectionRowCount,
                                startColumnIndex: 3,
                                endColumnIndex: 4,
                              },
                            ],
                          },
                        },
                        targetAxis: 'LEFT_AXIS',
                      },
                    ],
                    headerCount: 1,
                  },
                },
                position: {
                  overlayPosition: {
                    anchorCell: { sheetId: 0, rowIndex: 1, columnIndex: 5 },
                    widthPixels: 560,
                    heightPixels: 340,
                  },
                },
              },
            },
          },
        ],
      }),
    }
  );

  if (!chartBatchRes.ok) {
    const errBody = await chartBatchRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || 'Spreadsheet written, but failed to generate Google Sheets chart.');
  }

  return {
    spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    title,
    rowsExported:
      payload.ranges.sectionRows.length -
      1 +
      (payload.ranges.studentRows.length - 1) +
      (payload.ranges.scheduleRows.length - 1),
  };
}
