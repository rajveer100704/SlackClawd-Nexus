
import { googleClient } from '../channels/google/google-client.js';
import { FunctionDeclaration, SchemaType } from '@google/generative-ai';
import { createModuleLogger } from '../utils/logger.js';

const logger = createModuleLogger('calendar-tools');

const stringProp = (desc: string): any => ({
    type: SchemaType.STRING,
    description: desc,
});

export const CALENDAR_TOOLS: FunctionDeclaration[] = [
    {
        name: 'calendar_list_events',
        description: 'List upcoming calendar events.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                max_results: { type: SchemaType.NUMBER, description: 'Max events to return (default 10)' },
            },
        },
    },
    {
        name: 'calendar_create_event',
        description: 'Create a new calendar event.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                summary: stringProp('Event title'),
                start_time: stringProp('Start time (ISO string)'),
                end_time: stringProp('End time (ISO string)'),
                description: stringProp('Event description'),
            },
            required: ['summary', 'start_time', 'end_time'],
        },
    },
];

export async function executeCalendarTool(name: string, args: any): Promise<string> {
    if (!googleClient.isInitialized()) return 'Google Calendar integration disabled (missing refresh token)';

    try {
        switch (name) {
            case 'calendar_list_events': {
                const res = await googleClient.calendar.events.list({
                    calendarId: 'primary',
                    timeMin: new Date().toISOString(),
                    maxResults: args.max_results || 10,
                    singleEvents: true,
                    orderBy: 'startTime',
                });
                const events = res.data.items || [];
                if (events.length === 0) return 'No upcoming events found.';
                return events.map((event: any) => {
                    const start = event.start.dateTime || event.start.date;
                    return `- ${start}: ${event.summary}`;
                }).join('\n');
            }

            case 'calendar_create_event': {
                const event = {
                    summary: args.summary,
                    description: args.description,
                    start: { dateTime: args.start_time },
                    end: { dateTime: args.end_time },
                };
                const res = await googleClient.calendar.events.insert({
                    calendarId: 'primary',
                    requestBody: event,
                });
                return `Event created: ${res.data.htmlLink}`;
            }

            default:
                return `Unknown calendar tool: ${name}`;
        }
    } catch (error: any) {
        logger.error(`Calendar tool failed: ${name}`, { error: error.message });
        return `Error executing ${name}: ${error.message}`;
    }
}
